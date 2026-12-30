import { createWorker } from 'tesseract.js';
import { getTodayIso, getVisibleColumns, ParsedSheet } from './spreadsheet';
import {
  detectCategoryFromText,
  parseQuickExpenseText,
} from './quickParse';

export interface OcrProgressUpdate {
  progress: number;
  status: string;
}

const SKIP_MERCHANT_REGEX =
  /^(tax\s+invoice|invoice|retail\s+invoice|cash\s+memo|bill\s+of\s+supply|receipt|original|duplicate|gstin|gst\s+no|pan|cin|fssai|tel|phone|mob|mobile|email|www\.|http|date|bill\s+no|inv\s+no|order\s+id|customer|sold\s+by|thank\s+you|welcome)/i;

const TOTAL_LINE_REGEX =
  /\b(grand\s*total|net\s*payable|amount\s*payable|total\s*payable|total\s*amount|bill\s*total|net\s*total|amount\s*due|total\s*due|invoice\s*total|final\s*total|balance\s*due|total)\b/i;

const IGNORED_TOTAL_REGEX =
  /\b(sub\s*total|subtotal|total\s*qty|total\s*quantity|total\s*items?|total\s*discount|total\s*savings?|total\s*tax|total\s*gst|sgst|cgst|igst|round\s*off)\b/i;

function extractNumbersFromLine(line: string): number[] {
  const matches = Array.from(
    line.matchAll(/(?:₹|rs\.?|inr|\$|€|£)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/gi)
  );
  const out: number[] = [];
  for (const m of matches) {
    const cleaned = m[1].replace(/,/g, '');
    const num = Number(cleaned);
    if (!Number.isNaN(num) && Number.isFinite(num) && num > 0 && num < 10_000_000) {
      out.push(num);
    }
  }
  return out;
}

function extractInvoiceTotal(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Prioritize strong total labels (bottom-up because invoices put final total last)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!TOTAL_LINE_REGEX.test(line) || IGNORED_TOTAL_REGEX.test(line)) {
        continue;
      }
      if (pass === 0 && !/(grand|net|payable|amount\s*due|bill\s*total|final|invoice\s*total)/i.test(line)) {
        continue;
      }
      const nums = extractNumbersFromLine(line);
      if (nums.length > 0) {
        return String(nums[nums.length - 1]);
      }
      // Check next line if amount wrapped onto its own line
      const nextLine = lines[i + 1];
      if (nextLine) {
        const nextNums = extractNumbersFromLine(nextLine);
        if (nextNums.length > 0) {
          return String(nextNums[nextNums.length - 1]);
        }
      }
    }
  }

  // 2. Fallback: look for currency-prefixed amounts and take the largest decimal/reasonable value
  const currencyMatches = Array.from(
    rawText.matchAll(/(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp)\s*)\s*(\d[\d,]*(?:\.\d{1,2})?)/gi)
  );
  if (currencyMatches.length > 0) {
    const vals = currencyMatches
      .map((m) => Number(m[1].replace(/,/g, '')))
      .filter((n) => !Number.isNaN(n) && n > 0 && n < 10_000_000);
    if (vals.length > 0) {
      return String(Math.max(...vals));
    }
  }

  return '';
}

function extractMerchantName(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[^\w\s&.,'-]/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter((l) => l.length >= 3);

  for (const line of lines.slice(0, 8)) {
    if (SKIP_MERCHANT_REGEX.test(line)) continue;
    // Skip lines that are mostly digits / punctuation (phone numbers, PIN codes, dates)
    const letters = (line.match(/[a-zA-Z]/g) ?? []).length;
    const digits = (line.match(/\d/g) ?? []).length;
    if (letters < 3 || digits > letters) continue;
    return line.slice(0, 80);
  }

  return '';
}

function extractInvoiceDate(rawText: string): string | null {
  const iso = rawText.match(/\b((?:19|20)\d{2})[\/\-](0?[1-9]|1[0-2])[\/\-](0?[1-9]|[12]\d|3[01])\b/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  const dmy = rawText.match(
    /\b(0?[1-9]|[12]\d|3[01])[\/\-.](0?[1-9]|1[0-2])[\/\-.]((?:19|20)?\d{2})\b/
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const months: Record<string, string> = {
    jan: '01',
    feb: '02',
    mar: '03',
    apr: '04',
    may: '05',
    jun: '06',
    jul: '07',
    aug: '08',
    sep: '09',
    sept: '09',
    oct: '10',
    nov: '11',
    dec: '12',
  };
  const named = rawText.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s,.-]*((?:19|20)?\d{2})\b/i
  );
  if (named) {
    const day = String(Number(named[1])).padStart(2, '0');
    const month = months[named[2].toLowerCase()];
    let year = Number(named[3]);
    if (year < 100) year += 2000;
    if (month) return `${year}-${month}-${day}`;
  }

  return null;
}

export async function extractInvoiceTextFromImage(
  file: File,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<string> {
  onProgress?.({ progress: 0.05, status: 'Starting reader…' });
  const worker = await createWorker('eng', 1, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        const label =
          msg.status === 'recognizing text'
            ? 'Reading invoice text…'
            : msg.status === 'loading language traineddata'
              ? 'Loading text model (first time only)…'
              : 'Preparing image…';
        onProgress?.({
          progress: Math.max(0.05, Math.min(1, msg.progress)),
          status: label,
        });
      }
    },
  });

  try {
    const result = await worker.recognize(file);
    return (result.data.text ?? '').trim();
  } finally {
    await worker.terminate();
  }
}

export function parseInvoiceOcrText(
  rawText: string,
  sheet: ParsedSheet,
  fallbackFileName?: string,
  options?: { preserveDateIfMissing?: boolean }
): string[] {
  const baseParsed = parseQuickExpenseText(rawText.replace(/\n+/g, ' '), sheet, options);
  const values =
    baseParsed[0]?.values.map((v) => v.trim()) ?? sheet.columns.map(() => '');

  const visibleCols = getVisibleColumns(sheet);
  const dateCol = visibleCols.find((c) => c.type === 'date')?.index ?? null;
  const amountCol = visibleCols.find((c) => c.type === 'number')?.index ?? null;
  const categoryCol =
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        /\btype\b/i.test(c.name)
    )?.index ??
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        (/\b(category|group|head|bucket|tag)\b/i.test(c.name) ||
          Boolean(c.validationOptions?.length) ||
          c.type === 'category')
    )?.index ??
    null;
  const descriptionCol =
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        c.index !== categoryCol &&
        (/\b(desc|description|item|note|memo|detail|particular|merchant|vendor|name)\b/i.test(
          c.name
        ) ||
          c.type === 'text')
    )?.index ?? null;

  const detectedTotal = extractInvoiceTotal(rawText);
  if (amountCol !== null && detectedTotal) {
    values[amountCol] = detectedTotal;
  }

  const detectedDate = extractInvoiceDate(rawText);
  if (dateCol !== null) {
    if (detectedDate) {
      values[dateCol] = detectedDate;
    } else if (!values[dateCol] && !options?.preserveDateIfMissing) {
      values[dateCol] = getTodayIso();
    }
  }

  const merchant = extractMerchantName(rawText);
  if (descriptionCol !== null) {
    if (merchant) {
      values[descriptionCol] = merchant;
    } else if (!values[descriptionCol] && fallbackFileName) {
      values[descriptionCol] = fallbackFileName.replace(/\.[^.]+$/, '');
    }
  }

  if (categoryCol !== null && !values[categoryCol]) {
    const cleanFile = fallbackFileName
      ? fallbackFileName.replace(/\.[^.]+$/, '').replace(/[_\-]+/g, ' ')
      : '';
    values[categoryCol] = detectCategoryFromText(
      [merchant, rawText, cleanFile].filter(Boolean).join(' '),
      sheet,
      categoryCol,
      descriptionCol
    );
  }

  return values;
}
