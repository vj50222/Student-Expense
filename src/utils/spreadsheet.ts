import * as XLSX from 'xlsx';
import { extractWorkbookListValidations } from './dataValidation';

export const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLS_MIME = 'application/vnd.ms-excel';
export const CSV_MIME = 'text/csv';

export type ColumnType = 'date' | 'number' | 'category' | 'text';

export interface SheetColumn {
  index: number;
  name: string;
  type: ColumnType;
  suggestions: string[];
  validationOptions?: string[];
  hidden?: boolean;
}

export function getVisibleColumns(sheet: ParsedSheet): SheetColumn[] {
  return sheet.columns.filter((c) => !c.hidden);
}

export interface SheetRow {
  id: string;
  values: string[];
}

export interface ParsedSheet {
  name: string;
  preambleRows: unknown[][];
  headerRowIndex: number;
  columns: SheetColumn[];
  rows: SheetRow[];
}

export interface ParsedWorkbook {
  sheetNames: string[];
  sheets: Record<string, ParsedSheet>;
}

export interface ColumnMapping {
  dateCol: number | null;
  amountCol: number | null;
  categoryCol: number | null;
  descriptionCol: number | null;
}

export interface SheetSummary {
  total: number;
  totalExpense: number;
  totalCredit: number;
  count: number;
  average: number;
  largest: number;
  dateRange: string | null;
  currencySymbol: string;
  byCategory: { name: string; value: number; count: number }[];
  byPeriod: { period: string; value: number; count: number }[];
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).trim();
}

export function parseNumericValue(raw: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isParenNegative = trimmed.startsWith('(') && trimmed.endsWith(')');
  const cleaned = trimmed
    .replace(/[()]/g, '')
    .replace(/[₹$€£¥,\s]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const num = Number(cleaned);
  if (Number.isNaN(num) || !Number.isFinite(num)) return null;
  return isParenNegative ? -num : num;
}

export function detectCurrencySymbol(
  rows: SheetRow[],
  amountCol: number | null,
  headers: SheetColumn[]
): string {
  if (amountCol === null) return '';
  const headerName = headers[amountCol]?.name ?? '';
  const candidates = [
    headerName,
    ...rows.slice(0, 40).map((r) => r.values[amountCol] ?? ''),
  ];
  for (const text of candidates) {
    if (text.includes('₹') || /\bINR\b|\bRs\.?\b/i.test(text)) return '₹';
    if (text.includes('$') || /\bUSD\b/i.test(text)) return '$';
    if (text.includes('€') || /\bEUR\b/i.test(text)) return '€';
    if (text.includes('£') || /\bGBP\b/i.test(text)) return '£';
  }
  return '';
}

export function formatAmount(value: number, currencySymbol: string): string {
  const abs = Math.abs(value);
  const locale = currencySymbol === '₹' ? 'en-IN' : 'en-US';
  const formatted = abs.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sign = value < 0 ? '-' : '';
  return `${sign}${currencySymbol}${formatted}`;
}

export const CREDIT_TYPE_LABEL = 'Credit';

export const DEFAULT_TYPE_OPTIONS: string[] = [
  'Food & Dining',
  'Credit',
  'Stationary & Supplies',
  'Transport',
  'Medicine & Hospital',
  'Toiletries & Groceries',
  'PG/Hostel & College Fees',
  'Other Misc',
];

export function isPaymentModeColumn(name: string): boolean {
  return /\bpayment\s*mode\b/i.test(name.trim());
}

export function isRemarksColumn(name: string): boolean {
  return /\bremarks?\b/i.test(name.trim());
}

export function isTypeColumn(name: string): boolean {
  return /\btype\b/i.test(name.trim());
}

export function isCreditType(value: string): boolean {
  return value.trim().toLowerCase() === 'credit';
}

export function ensureCreditOptionOnColumns(
  columns: SheetColumn[]
): SheetColumn[] {
  return columns.map((col) => {
    if (isPaymentModeColumn(col.name) || isRemarksColumn(col.name)) {
      return { ...col, hidden: true };
    }
    if (col.hidden || !isTypeColumn(col.name)) return col;

    return {
      ...col,
      type: 'category',
      suggestions: [...DEFAULT_TYPE_OPTIONS],
      validationOptions: [...DEFAULT_TYPE_OPTIONS],
    };
  });
}

export function normalizeWorkbookPaymentOptions(
  workbook: ParsedWorkbook
): ParsedWorkbook {
  const nextSheets: Record<string, ParsedSheet> = {};
  for (const name of workbook.sheetNames) {
    const sheet = workbook.sheets[name];
    if (!sheet) continue;
    nextSheets[name] = {
      ...sheet,
      columns: ensureCreditOptionOnColumns(sheet.columns),
    };
  }
  return {
    ...workbook,
    sheets: nextSheets,
  };
}

export function findTypeAndAmountColumns(sheet: ParsedSheet): {
  typeColIndex: number | null;
  amountColIndex: number | null;
} {
  const visible = getVisibleColumns(sheet);
  const typeColIndex = visible.find((c) => isTypeColumn(c.name))?.index ?? null;
  const amountColIndex =
    visible.find((c) => c.type === 'number')?.index ?? null;
  return { typeColIndex, amountColIndex };
}

function isLikelyDateString(value: string): boolean {
  if (!value) return false;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(value)) return true;
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(value)) return true;
  const parsed = Date.parse(value);
  return !Number.isNaN(parsed) && /[\/\-a-zA-Z]/.test(value);
}

function parseDateValue(value: string): Date | null {
  if (!value) return null;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dmyMatch = value.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    // Assume day/month when first number exceeds 12
    const month = a > 12 ? b : a;
    const day = a > 12 ? a : b;
    const dt = new Date(year, month - 1, day);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function inferColumnType(header: string, sampleValues: string[]): ColumnType {
  const lower = header.toLowerCase();
  const nonEmpty = sampleValues.filter((v) => v.trim().length > 0);

  if (/\b(date|day|when|timestamp|time|month)\b/.test(lower)) {
    return 'date';
  }
  if (
    /\b(amount|cost|price|total|spent|spend|expense|debit|credit|value|inr|usd|rs|balance|fee|bill|paid)\b/.test(
      lower
    )
  ) {
    return 'number';
  }
  if (
    /\b(category|type|group|payment|mode|method|account|tag|paid by|person|member|status)\b/.test(
      lower
    )
  ) {
    return 'category';
  }

  if (nonEmpty.length > 0) {
    const dateCount = nonEmpty.filter(isLikelyDateString).length;
    if (dateCount / nonEmpty.length >= 0.7) return 'date';

    const numCount = nonEmpty.filter((v) => parseNumericValue(v) !== null).length;
    if (numCount / nonEmpty.length >= 0.75) return 'number';

    const unique = new Set(nonEmpty.map((v) => v.trim()));
    if (nonEmpty.length >= 4 && unique.size >= 2 && unique.size <= 14) {
      return 'category';
    }
  }

  return 'text';
}

function detectHeaderRowIndex(aoa: unknown[][]): number {
  const maxScan = Math.min(aoa.length, 15);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const row = aoa[i] ?? [];
    const nonEmptyCells = row
      .map(cellToString)
      .filter((s) => s.length > 0);
    if (nonEmptyCells.length === 0) continue;

    // Reward rows with multiple string-like header cells
    const stringLike = nonEmptyCells.filter(
      (s) => parseNumericValue(s) === null && !isLikelyDateString(s)
    ).length;
    const score = nonEmptyCells.length * 2 + stringLike;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
    if (nonEmptyCells.length >= 3 && stringLike >= 2) {
      return i;
    }
  }

  return bestIdx;
}

export function parseWorkbookBuffer(buffer: ArrayBuffer): ParsedWorkbook {
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true });
  const validationsBySheet = extractWorkbookListValidations(buffer, wb);
  const sheetNames = wb.SheetNames.length > 0 ? wb.SheetNames : ['Sheet1'];
  const sheets: Record<string, ParsedSheet> = {};

  for (const name of sheetNames) {
    const ws = wb.Sheets[name];
    const originCol = ws?.['!ref'] ? XLSX.utils.decode_range(ws['!ref']).s.c : 0;
    const sheetValidations = validationsBySheet[name] ?? {};
    const aoa: unknown[][] = ws
      ? (XLSX.utils.sheet_to_json(ws, {
          header: 1,
          defval: '',
          blankrows: false,
        }) as unknown[][])
      : [];

    if (aoa.length === 0) {
      sheets[name] = {
        name,
        preambleRows: [],
        headerRowIndex: 0,
        columns: [
          { index: 0, name: 'Date', type: 'date', suggestions: [] },
          { index: 1, name: 'Description', type: 'text', suggestions: [] },
          { index: 2, name: 'Category', type: 'category', suggestions: [] },
          { index: 3, name: 'Amount', type: 'number', suggestions: [] },
        ],
        rows: [],
      };
      continue;
    }

    const headerRowIndex = detectHeaderRowIndex(aoa);
    const preambleRows = aoa.slice(0, headerRowIndex);
    const rawHeaderRow = aoa[headerRowIndex] ?? [];
    const dataRowsAoa = aoa.slice(headerRowIndex + 1);

    let maxCols = rawHeaderRow.length;
    for (const r of dataRowsAoa) {
      if (r.length > maxCols) maxCols = r.length;
    }
    if (maxCols === 0) maxCols = 1;

    const rows: SheetRow[] = [];
    for (let i = 0; i < dataRowsAoa.length; i++) {
      const r = dataRowsAoa[i] ?? [];
      const values = Array.from({ length: maxCols }, (_, colIdx) =>
        cellToString(r[colIdx])
      );
      if (values.some((v) => v.length > 0)) {
        rows.push({
          id: `row-${name}-${i}-${Date.now()}`,
          values,
        });
      }
    }

    const usedNames = new Map<string, number>();
    const columns: SheetColumn[] = Array.from({ length: maxCols }, (_, idx) => {
      let header = cellToString(rawHeaderRow[idx]);
      if (!header) {
        header = `Column ${idx + 1}`;
      }
      const seen = usedNames.get(header) ?? 0;
      usedNames.set(header, seen + 1);
      if (seen > 0) {
        header = `${header} (${seen + 1})`;
      }

      const colValues = rows.map((r) => r.values[idx] ?? '');
      const validationOptions = sheetValidations[idx + originCol];
      const hasValidationList = Boolean(
        validationOptions && validationOptions.length > 0
      );
      const inferredType = inferColumnType(header, colValues.slice(0, 60));
      const type: ColumnType =
        hasValidationList && inferredType === 'text' ? 'category' : inferredType;

      let suggestions: string[] = [];
      if (hasValidationList && validationOptions) {
        suggestions = [...validationOptions];
      } else if (type === 'category' || type === 'text') {
        const counts = new Map<string, number>();
        for (const v of colValues) {
          const t = v.trim();
          if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
        }
        if (counts.size > 0 && counts.size <= 30) {
          suggestions = Array.from(counts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([label]) => label);
        }
      }

      return {
        index: idx,
        name: header,
        type,
        suggestions,
        ...(hasValidationList ? { validationOptions: [...validationOptions!] } : {}),
      };
    });

    const remarksIdx = (() => {
      for (let i = columns.length - 1; i >= 0; i--) {
        if (/\bremarks?\b/i.test(columns[i].name.trim())) {
          return i;
        }
      }
      return -1;
    })();

    const finalColumns: SheetColumn[] = ensureCreditOptionOnColumns(
      columns.map((col) => {
        const trimmedName = col.name.trim();
        const isExcludedHeader = /^(0|column\s+0|column\s+5)$/i.test(trimmedName);
        const isAfterRemarks = remarksIdx !== -1 && col.index > remarksIdx;
        return isExcludedHeader || isAfterRemarks
          ? { ...col, hidden: true }
          : col;
      })
    );

    sheets[name] = {
      name,
      preambleRows,
      headerRowIndex,
      columns: finalColumns,
      rows,
    };
  }

  return { sheetNames, sheets };
}

export function detectColumnMapping(sheet: ParsedSheet): ColumnMapping {
  const cols = getVisibleColumns(sheet);
  const findByRegex = (regex: RegExp, exclude: Array<number | null> = []) =>
    cols.find(
      (c) => !exclude.includes(c.index) && regex.test(c.name.toLowerCase())
    )?.index ?? null;

  let dateCol = findByRegex(/\b(date|day|when|timestamp)\b/);
  if (dateCol === null) {
    dateCol = cols.find((c) => c.type === 'date')?.index ?? null;
  }

  let amountCol = findByRegex(
    /\b(amount|cost|price|total|spent|spend|expense|debit|value|inr|usd|rs|paid|bill)\b/,
    [dateCol]
  );
  if (amountCol === null) {
    amountCol =
      cols.find((c) => c.type === 'number' && c.index !== dateCol)?.index ??
      null;
  }

  let categoryCol = findByRegex(
    /\b(category|type|group|tag|head|bucket|classification)\b/,
    [dateCol, amountCol]
  );
  if (categoryCol === null) {
    categoryCol =
      cols.find(
        (c) =>
          c.type === 'category' && c.index !== dateCol && c.index !== amountCol
      )?.index ?? null;
  }

  const assigned = [dateCol, amountCol, categoryCol];
  let descriptionCol = findByRegex(
    /\b(description|desc|particulars?|details?|item|merchant|vendor|note|memo)\b/,
    assigned
  );
  if (descriptionCol === null) {
    descriptionCol = findByRegex(/\b(name|expense)\b/, assigned);
  }
  if (descriptionCol === null) {
    descriptionCol =
      cols.find((c) => c.type === 'text' && !assigned.includes(c.index))
        ?.index ?? null;
  }
  if (descriptionCol === null) {
    descriptionCol =
      cols.find((c) => !assigned.includes(c.index))?.index ?? null;
  }

  return { dateCol, amountCol, categoryCol, descriptionCol };
}

export function computeSheetSummary(
  sheet: ParsedSheet,
  rows: SheetRow[],
  mapping: ColumnMapping
): SheetSummary {
  const currencySymbol = detectCurrencySymbol(
    rows,
    mapping.amountCol,
    sheet.columns
  );
  let total = 0;
  let totalExpense = 0;
  let totalCredit = 0;
  let count = 0;
  let largest = 0;
  let minDate: Date | null = null;
  let maxDate: Date | null = null;

  const categoryMap = new Map<string, { value: number; count: number }>();
  const periodMap = new Map<string, { value: number; count: number; sortKey: number }>();

  const { typeColIndex } = findTypeAndAmountColumns(sheet);

  for (const row of rows) {
    const rawAmount =
      mapping.amountCol !== null ? row.values[mapping.amountCol] ?? '' : '';
    const amount = mapping.amountCol !== null ? parseNumericValue(rawAmount) : null;
    const isCredit =
      typeColIndex !== null &&
      isCreditType(row.values[typeColIndex] ?? '');
    const signedAmount =
      amount !== null
        ? isCredit
          ? Math.abs(amount)
          : -Math.abs(amount)
        : null;

    if (signedAmount !== null && amount !== null) {
      total += signedAmount;
      if (isCredit) {
        totalCredit += Math.abs(amount);
      } else {
        totalExpense += Math.abs(amount);
      }
      count += 1;
      if (Math.abs(signedAmount) > Math.abs(largest)) {
        largest = signedAmount;
      }
    }

    if (mapping.categoryCol !== null && amount !== null && !isCredit) {
      const cat = (row.values[mapping.categoryCol] ?? '').trim() || 'Uncategorized';
      const entry = categoryMap.get(cat) ?? { value: 0, count: 0 };
      entry.value += Math.abs(amount);
      entry.count += 1;
      categoryMap.set(cat, entry);
    }

    if (mapping.dateCol !== null) {
      const dt = parseDateValue(row.values[mapping.dateCol] ?? '');
      if (dt) {
        if (!minDate || dt < minDate) minDate = dt;
        if (!maxDate || dt > maxDate) maxDate = dt;

        if (amount !== null && !isCredit) {
          const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          const label = dt.toLocaleDateString('en-US', {
            month: 'short',
            year: '2-digit',
          });
          const entry = periodMap.get(monthKey) ?? {
            value: 0,
            count: 0,
            sortKey: dt.getFullYear() * 100 + dt.getMonth(),
          };
          entry.value += Math.abs(amount);
          entry.count += 1;
          periodMap.set(monthKey, { ...entry, sortKey: entry.sortKey });
          void label;
        }
      }
    }
  }

  const byCategory = Array.from(categoryMap.entries())
    .map(([name, info]) => ({
      name,
      value: Math.round(info.value * 100) / 100,
      count: info.count,
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  const byPeriod = Array.from(periodMap.entries())
    .sort((a, b) => a[1].sortKey - b[1].sortKey)
    .map(([key, info]) => {
      const [y, m] = key.split('-').map(Number);
      const dt = new Date(y, m - 1, 1);
      return {
        period: dt.toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        }),
        value: Math.round(info.value * 100) / 100,
        count: info.count,
      };
    });

  let dateRange: string | null = null;
  if (minDate && maxDate) {
    const fmt = (d: Date) =>
      d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    dateRange =
      minDate.getTime() === maxDate.getTime()
        ? fmt(minDate)
        : `${fmt(minDate)} – ${fmt(maxDate)}`;
  }

  return {
    total,
    totalExpense,
    totalCredit,
    count,
    average: count > 0 ? total / count : 0,
    largest,
    dateRange,
    currencySymbol,
    byCategory,
    byPeriod,
  };
}

export function serializeWorkbook(
  workbook: ParsedWorkbook,
  fileName: string,
  mimeType: string
): { buffer: ArrayBuffer; contentType: string; extension: string } {
  const wb = XLSX.utils.book_new();

  for (const name of workbook.sheetNames) {
    const sheet = workbook.sheets[name];
    if (!sheet) continue;
    const headerRow = sheet.columns.map((c) => c.name);
    const dataRows = sheet.rows.map((row) =>
      sheet.columns.map((col, idx) => {
        const raw = row.values[idx] ?? '';
        if (col.type === 'number') {
          const parsed = parseNumericValue(raw);
          if (parsed !== null && !/[₹$€£]/.test(raw)) {
            return parsed;
          }
        }
        return raw;
      })
    );
    const aoa: unknown[][] = [...sheet.preambleRows, headerRow, ...dataRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, name);
  }

  const lowerName = fileName.toLowerCase();
  if (mimeType === CSV_MIME || lowerName.endsWith('.csv')) {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const csvText = firstSheet ? XLSX.utils.sheet_to_csv(firstSheet) : '';
    const encoded = new TextEncoder().encode(csvText).buffer;
    return { buffer: encoded, contentType: CSV_MIME, extension: '.csv' };
  }

  if (mimeType === XLS_MIME || lowerName.endsWith('.xls')) {
    const out = XLSX.write(wb, { type: 'array', bookType: 'biff8' }) as ArrayBuffer;
    return { buffer: out, contentType: XLS_MIME, extension: '.xls' };
  }

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return { buffer: out, contentType: XLSX_MIME, extension: '.xlsx' };
}

export function createBlankWorkbook(sheetName = 'Expenses'): ParsedWorkbook {
  return {
    sheetNames: [sheetName],
    sheets: {
      [sheetName]: {
        name: sheetName,
        preambleRows: [],
        headerRowIndex: 0,
        columns: [
          { index: 0, name: 'Date', type: 'date', suggestions: [] },
          {
            index: 1,
            name: 'Type',
            type: 'category',
            suggestions: [...DEFAULT_TYPE_OPTIONS],
            validationOptions: [...DEFAULT_TYPE_OPTIONS],
          },
          { index: 2, name: 'Description', type: 'text', suggestions: [] },
          { index: 3, name: 'Amount', type: 'number', suggestions: [] },
        ],
        rows: [],
      },
    },
  };
}

export function triggerDownload(
  buffer: ArrayBuffer,
  contentType: string,
  fileName: string
) {
  const blob = new Blob([buffer], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSheetToCsv(sheet: ParsedSheet, rows: SheetRow[], fileName: string) {
  const visibleCols = getVisibleColumns(sheet);
  const aoa = [
    visibleCols.map((c) => c.name),
    ...rows.map((r) => visibleCols.map((c) => r.values[c.index] ?? '')),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const encoded = new TextEncoder().encode(csv).buffer;
  const baseName = fileName.replace(/\.(xls|xlsx|csv)$/i, '');
  triggerDownload(encoded, CSV_MIME, `${baseName}-${sheet.name}.csv`);
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeDiffCounts(
  original: ParsedWorkbook | null,
  current: ParsedWorkbook | null
): { added: number; edited: number; deleted: number; total: number } {
  if (!original || !current) {
    return { added: 0, edited: 0, deleted: 0, total: 0 };
  }
  let added = 0;
  let edited = 0;
  let deleted = 0;

  for (const name of current.sheetNames) {
    const origSheet = original.sheets[name];
    const currSheet = current.sheets[name];
    if (!origSheet || !currSheet) continue;

    const origById = new Map(origSheet.rows.map((r) => [r.id, r]));
    const currIds = new Set(currSheet.rows.map((r) => r.id));

    for (const row of currSheet.rows) {
      const origRow = origById.get(row.id);
      if (!origRow) {
        added += 1;
      } else {
        const changed = row.values.some(
          (val, idx) => val !== (origRow.values[idx] ?? '')
        );
        if (changed) edited += 1;
      }
    }

    for (const origRow of origSheet.rows) {
      if (!currIds.has(origRow.id)) {
        deleted += 1;
      }
    }
  }

  return { added, edited, deleted, total: added + edited + deleted };
}
