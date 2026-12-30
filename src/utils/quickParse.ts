import { getTodayIso, getVisibleColumns, ParsedSheet } from './spreadsheet';

export interface ParsedQuickEntry {
  values: string[];
  note: string;
}

const HOUSEHOLD_CATEGORY_KEYWORDS: Array<{
  category: string;
  optionAliases: string[];
  words: string[];
}> = [
  {
    category: 'Credit',
    optionAliases: [
      'credit',
      'refund',
      'cashback',
      'income',
      'salary',
      'allowance',
      'pocket money',
      'reimbursement',
      'deposit',
      'received',
    ],
    words: [
      'credit',
      'credited',
      'refund',
      'refunded',
      'cashback',
      'cash back',
      'reimbursement',
      'reimbursed',
      'salary',
      'stipend',
      'scholarship',
      'allowance',
      'pocket money',
      'bonus',
      'received',
      'reversal',
      'deposit',
      'income',
      'credit note',
    ],
  },
  {
    category: 'Toiletries & Groceries',
    optionAliases: [
      'toiletries & groceries',
      'toiletries',
      'groceries',
      'grocery',
      'veg',
      'vegetable',
      'vegetables',
      'fruits',
      'milk',
      'dairy',
      'ration',
      'provision',
      'provisions',
      'supermarket',
      'kirana',
      'pantry',
    ],
    words: [
      'toiletries',
      'toiletry',
      'soap',
      'shampoo',
      'conditioner',
      'toothpaste',
      'toothbrush',
      'face wash',
      'body wash',
      'deodorant',
      'perfume',
      'skincare',
      'moisturizer',
      'sunscreen',
      'tissue',
      'tissues',
      'sanitary',
      'detergent',
      'washing powder',
      'liquid soap',
      'handwash',
      'grocery',
      'groceries',
      'milk',
      'aavin',
      'amul',
      'nandini',
      'veg',
      'vegetable',
      'vegetables',
      'veggies',
      'veggie',
      'fruit',
      'fruits',
      'rice',
      'dal',
      'dhal',
      'atta',
      'flour',
      'sugar',
      'salt',
      'oil',
      'ghee',
      'spice',
      'spices',
      'masala',
      'bread',
      'egg',
      'eggs',
      'curd',
      'yogurt',
      'butter',
      'cheese',
      'paneer',
      'meat',
      'chicken',
      'fish',
      'mutton',
      'onion',
      'tomato',
      'potato',
      'banana',
      'apple',
      'supermarket',
      'hypermarket',
      'mart',
      'bazaar',
      'provision',
      'provisions',
      'bigbasket',
      'blinkit',
      'zepto',
      'instamart',
      'dmart',
      'kirana',
      'ration',
      'fresh',
      'organic',
      'produce',
      'reliance fresh',
      'reliance smart',
      'nilgiris',
      'pazhamudir',
      'spencers',
      'lulu',
      'star bazaar',
      'natures basket',
      'costco',
      'walmart',
      'aldi',
      'trader joe',
      'whole foods',
    ],
  },
  {
    category: 'Food & Dining',
    optionAliases: [
      'food & dining',
      'food',
      'dining',
      'restaurant',
      'outside food',
      'eating out',
      'takeout',
      'takeaway',
      'snacks',
      'cafe',
      'coffee',
      'bakery',
      'lunch',
      'dinner',
      'breakfast',
    ],
    words: [
      'food',
      'foods',
      'dining',
      'dine',
      'lunch',
      'dinner',
      'breakfast',
      'brunch',
      'snack',
      'snacks',
      'coffee',
      'tea',
      'chai',
      'juice',
      'restaurant',
      'restaurants',
      'hotel',
      'eatery',
      'cafe',
      'kitchen',
      'swiggy',
      'zomato',
      'ubereats',
      'pizza',
      'dominos',
      'domino',
      'burger',
      'kfc',
      'mcdonald',
      'mcdonalds',
      'subway',
      'starbucks',
      'bakery',
      'cake',
      'sweet',
      'sweets',
      'mithai',
      'ice cream',
      'meal',
      'meals',
      'tiffin',
      'canteen',
      'mess',
      'biryani',
      'dosa',
      'idli',
      'parotta',
      'takeaway',
      'takeout',
      'catering',
      'beverage',
    ],
  },
  {
    category: 'Stationary & Supplies',
    optionAliases: [
      'stationary & supplies',
      'stationery',
      'stationary',
      'supplies',
      'books',
      'education',
      'xerox',
      'print',
    ],
    words: [
      'stationary',
      'stationery',
      'supplies',
      'supply',
      'pen',
      'pens',
      'pencil',
      'pencils',
      'marker',
      'highlighter',
      'eraser',
      'sharpener',
      'ruler',
      'scale',
      'notebook',
      'notebooks',
      'textbook',
      'textbooks',
      'book',
      'books',
      'record',
      'folder',
      'file',
      'binder',
      'stapler',
      'glue',
      'tape',
      'scissors',
      'paper',
      'sheets',
      'a4',
      'print',
      'printing',
      'printout',
      'photocopy',
      'xerox',
      'binding',
      'lamination',
      'lab coat',
      'calculator',
      'assignment',
      'project',
      'chart',
      'sketch',
      'uniform',
      'library',
      'backpack',
      'bag',
      'school',
      'college',
      'tuition',
      'exam',
      'course',
    ],
  },
  {
    category: 'Transport',
    optionAliases: [
      'transport',
      'transportation',
      'travel',
      'fuel',
      'petrol',
      'diesel',
      'cab',
      'auto',
      'commute',
      'conveyance',
      'vehicle',
      'parking',
      'toll',
    ],
    words: [
      'auto',
      'rickshaw',
      'uber',
      'ola',
      'rapido',
      'cab',
      'taxi',
      'bus',
      'train',
      'irctc',
      'metro',
      'flight',
      'indigo',
      'redbus',
      'makemytrip',
      'petrol',
      'diesel',
      'fuel',
      'bunk',
      'shell',
      'indian oil',
      'iocl',
      'hpcl',
      'bpcl',
      'parking',
      'toll',
      'fastag',
      'travel',
      'commute',
      'conveyance',
      'puncture',
      'tyre',
      'tire',
      'car wash',
      'bike',
      'scooter',
      'ev charging',
      'transport',
      'transportation',
      'fare',
      'ticket',
    ],
  },
  {
    category: 'Medicine & Hospital',
    optionAliases: [
      'medicine & hospital',
      'medicine',
      'medicines',
      'hospital',
      'medical',
      'pharmacy',
      'doctor',
      'clinic',
      'health',
      'healthcare',
      'dental',
    ],
    words: [
      'medicine',
      'medicines',
      'medical',
      'pharmacy',
      'pharma',
      'chemist',
      'drug',
      'medplus',
      'netmeds',
      'pharmeasy',
      '1mg',
      'doctor',
      'hospital',
      'clinic',
      'nursing',
      'apollo',
      'health',
      'healthcare',
      'checkup',
      'consultation',
      'dentist',
      'dental',
      'optical',
      'eye',
      'lab',
      'diagnostic',
      'diagnostics',
      'thyrocare',
      'scan',
      'blood test',
      'xray',
      'tablet',
      'tablets',
      'syrup',
      'capsule',
      'prescription',
      'vitamin',
      'therapy',
      'physio',
      'ointment',
      'bandage',
      'first aid',
    ],
  },
  {
    category: 'PG/Hostel & College Fees',
    optionAliases: [
      'pg/hostel & college fees',
      'pg',
      'hostel',
      'college fees',
      'college fee',
      'tuition',
      'fees',
      'fee',
      'rent',
    ],
    words: [
      'pg',
      'paying guest',
      'hostel',
      'dorm',
      'dormitory',
      'room rent',
      'house rent',
      'rent',
      'college fee',
      'college fees',
      'tuition',
      'tuition fee',
      'tuition fees',
      'semester fee',
      'semester fees',
      'exam fee',
      'exam fees',
      'library fee',
      'lab fee',
      'admission fee',
      'mess fee',
      'mess bill',
      'mess',
      'university',
      'college',
      'school fee',
      'fees',
      'fee',
      'deposit',
      'maintenance',
      'eb bill',
      'electricity',
      'water bill',
    ],
  },
  {
    category: 'Other Misc',
    optionAliases: [
      'other misc',
      'other',
      'others',
      'misc',
      'miscellaneous',
    ],
    words: [
      'misc',
      'miscellaneous',
      'other',
      'recharge',
      'mobile',
      'phone',
      'internet',
      'wifi',
      'broadband',
      'airtel',
      'jio',
      'laundry',
      'ironing',
      'haircut',
      'salon',
      'parlour',
      'movie',
      'cinema',
      'netflix',
      'spotify',
      'subscription',
      'gift',
      'clothes',
      'clothing',
      'shoes',
      'amazon',
      'flipkart',
      'myntra',
      'rent',
      'hostel',
      'electricity',
      'bill',
      'repair',
    ],
  },
];

const PAYMENT_KEYWORDS: Array<{ label: string; regex: RegExp }> = [
  { label: 'GPay', regex: /\b(gpay|google\s*pay)\b/i },
  { label: 'PhonePe', regex: /\bphone\s*pe\b/i },
  { label: 'Paytm', regex: /\bpaytm\b/i },
  { label: 'UPI', regex: /\bupi\b/i },
  { label: 'Credit Card', regex: /\bcredit\s*card\b/i },
  { label: 'Debit Card', regex: /\bdebit\s*card\b/i },
  { label: 'Card', regex: /\bcard\b/i },
  { label: 'Cash', regex: /\bcash\b/i },
  { label: 'Net Banking', regex: /\b(net\s*banking|bank\s*transfer|neft|imps)\b/i },
];

const MONTH_NAMES: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractDateFromText(text: string): { iso: string | null; matched: string | null } {
  const isoMatch = text.match(/\b(\d{4}-\d{1,2}-\d{1,2})\b/);
  if (isoMatch) {
    const [y, m, d] = isoMatch[1].split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: toIsoDate(dt), matched: isoMatch[0] };
    }
  }

  const slashMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    let year = slashMatch[3] ? Number(slashMatch[3]) : new Date().getFullYear();
    if (year < 100) year += 2000;
    const day = a > 12 ? a : a;
    const month = a > 12 ? b : b;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dt = new Date(year, month - 1, day);
      if (!Number.isNaN(dt.getTime())) {
        return { iso: toIsoDate(dt), matched: slashMatch[0] };
      }
    }
  }

  const monMatch = text.match(
    /\b(\d{1,2})\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+(\d{4}))?\b/i
  );
  if (monMatch) {
    const day = Number(monMatch[1]);
    const month = MONTH_NAMES[monMatch[2].toLowerCase()];
    const year = monMatch[3] ? Number(monMatch[3]) : new Date().getFullYear();
    const dt = new Date(year, month, day);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: toIsoDate(dt), matched: monMatch[0] };
    }
  }

  if (/\byesterday\b/i.test(text)) {
    const dt = new Date();
    dt.setDate(dt.getDate() - 1);
    return { iso: toIsoDate(dt), matched: text.match(/\byesterday\b/i)?.[0] ?? 'yesterday' };
  }

  if (/\btoday\b/i.test(text)) {
    return { iso: getTodayIso(), matched: text.match(/\btoday\b/i)?.[0] ?? 'today' };
  }

  return { iso: null, matched: null };
}

function extractAmountFromText(text: string): { amount: string; matched: string | null } {
  // Prioritize currency-prefixed amounts (e.g., ₹450, Rs. 450, $12.50, INR 1,200)
  const currencyMatch = text.match(
    /(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp)\s*)\s*(\d[\d,]*(?:\.\d{1,2})?)/i
  );
  if (currencyMatch) {
    return {
      amount: currencyMatch[1].replace(/,/g, ''),
      matched: currencyMatch[0],
    };
  }

  // Fallback to standalone number (avoiding 4-digit years when another number exists)
  const numbers = Array.from(text.matchAll(/\b(\d[\d,]*(?:\.\d{1,2})?)\b/g));
  if (numbers.length === 0) {
    return { amount: '', matched: null };
  }

  const nonYear = numbers.find((m) => {
    const val = m[1].replace(/,/g, '');
    return !/^(19|20)\d{2}$/.test(val);
  });
  const chosen = nonYear ?? numbers[0];
  return {
    amount: chosen[1].replace(/,/g, ''),
    matched: chosen[0],
  };
}

function detectPaymentMethod(
  text: string,
  suggestions: string[]
): { value: string; matched: string | null } {
  for (const s of suggestions) {
    const clean = s.trim();
    if (!clean) continue;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'i');
    const m = text.match(re);
    if (m) return { value: clean, matched: m[0] };
  }

  for (const item of PAYMENT_KEYWORDS) {
    const m = text.match(item.regex);
    if (m) return { value: item.label, matched: m[0] };
  }

  return { value: '', matched: null };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getColumnOptions(
  sheet: ParsedSheet,
  colIndex: number
): { options: string[]; isStrictDropdown: boolean } {
  const col = sheet.columns[colIndex];
  if (!col) return { options: [], isStrictDropdown: false };
  const hasValidation = Boolean(
    col.validationOptions && col.validationOptions.length > 0
  );
  if (hasValidation) {
    return {
      options: col.validationOptions!.map((o) => o.trim()).filter(Boolean),
      isStrictDropdown: true,
    };
  }
  return {
    options: col.suggestions.map((o) => o.trim()).filter(Boolean),
    isStrictDropdown: false,
  };
}

function matchFromHistory(
  text: string,
  sheet: ParsedSheet,
  categoryCol: number,
  descriptionCol: number | null,
  allowedOptions: string[],
  isStrictDropdown: boolean
): string {
  if (descriptionCol === null || sheet.rows.length === 0) return '';
  const lower = text.toLowerCase();
  const allowedLookup = new Map<string, string>();
  for (const opt of allowedOptions) {
    allowedLookup.set(opt.toLowerCase(), opt);
  }

  // Look for the longest matching past description token/phrase that has a category
  let bestScore = 0;
  let bestCategory = '';

  const seen = new Set<string>();
  for (const row of sheet.rows.slice(0, 300)) {
    const pastDesc = (row.values[descriptionCol] ?? '').trim();
    const pastCat = (row.values[categoryCol] ?? '').trim();
    if (!pastDesc || !pastCat || pastDesc.length < 3) continue;

    const resolvedCat = isStrictDropdown
      ? allowedLookup.get(pastCat.toLowerCase()) ?? ''
      : pastCat;
    if (!resolvedCat) continue;

    const descLower = pastDesc.toLowerCase();
    if (seen.has(`${descLower}|${resolvedCat}`)) continue;
    seen.add(`${descLower}|${resolvedCat}`);

    const phraseRe = new RegExp(`\\b${escapeRegex(descLower)}\\b`, 'i');
    if (phraseRe.test(lower)) {
      const score = descLower.length + 100;
      if (score > bestScore) {
        bestScore = score;
        bestCategory = resolvedCat;
      }
      continue;
    }

    // Check individual meaningful words (>= 4 chars) from past description
    const tokens = descLower
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4 && !/^(bill|paid|from|with|invoice|receipt|total|store|shop|india|pvt|ltd)$/.test(t));
    for (const tok of tokens) {
      const tokRe = new RegExp(`\\b${escapeRegex(tok)}\\b`, 'i');
      if (tokRe.test(lower) && tok.length > bestScore) {
        bestScore = tok.length;
        bestCategory = resolvedCat;
      }
    }
  }

  return bestCategory;
}

function matchBestAllowedOptionForGroup(
  group: (typeof HOUSEHOLD_CATEGORY_KEYWORDS)[number],
  options: string[]
): string {
  if (options.length === 0) return '';
  const targetNames = [group.category.toLowerCase(), ...group.optionAliases];

  // Exact match (case-insensitive)
  for (const target of targetNames) {
    const exact = options.find((opt) => opt.toLowerCase() === target);
    if (exact) return exact;
  }

  // Word-boundary match inside multi-word sheet options (e.g., "Grocery & Veg", "EB / Power")
  let bestOption = '';
  let bestScore = 0;
  for (const opt of options) {
    const optLower = opt.toLowerCase();
    for (let i = 0; i < targetNames.length; i += 1) {
      const target = targetNames[i];
      if (target === 'credit' && optLower.includes('credit card')) continue;
      const re = new RegExp(`\\b${escapeRegex(target)}\\b`, 'i');
      if (re.test(optLower)) {
        const score = (i === 0 ? 10 : 5) + target.length;
        if (score > bestScore) {
          bestScore = score;
          bestOption = opt;
        }
      }
    }
  }

  return bestOption;
}

export function detectCategoryFromText(
  text: string,
  sheet: ParsedSheet,
  categoryCol: number,
  descriptionCol: number | null = null
): string {
  const cleanText = text.trim();
  if (!cleanText) return '';

  // Avoid treating "credit card" as the "Credit" type
  const sanitized = cleanText.replace(/\bcredit\s*card\b/gi, ' ');
  const lower = sanitized.toLowerCase();
  const { options, isStrictDropdown } = getColumnOptions(sheet, categoryCol);

  // 1. Exact word-boundary match against existing Type / Category options (longest first)
  const sortedOptions = [...options].sort((a, b) => b.length - a.length);
  for (const opt of sortedOptions) {
    if (opt.length < 2) continue;
    const re = new RegExp(`\\b${escapeRegex(opt)}\\b`, 'i');
    if (re.test(sanitized)) {
      return opt;
    }
  }

  // 2. Match merchant/description against past entries already saved in the sheet
  const historyMatch = matchFromHistory(
    sanitized,
    sheet,
    categoryCol,
    descriptionCol,
    options,
    isStrictDropdown
  );
  if (historyMatch) return historyMatch;

  // 3. Score household keyword groups against the text and map to the sheet's own option labels
  let bestGroup: (typeof HOUSEHOLD_CATEGORY_KEYWORDS)[number] | null = null;
  let bestHits = 0;
  let bestMappedOption = '';

  for (const group of HOUSEHOLD_CATEGORY_KEYWORDS) {
    let hits = 0;
    for (const word of group.words) {
      if (word === 'credit' && !/\bcredit\b(?!\s*card)/i.test(lower)) continue;
      const re = new RegExp(`\\b${escapeRegex(word)}\\b`, 'i');
      if (re.test(lower)) {
        hits += word.includes(' ') ? 3 : 2;
      }
    }
    if (hits === 0) continue;

    const mappedOption = matchBestAllowedOptionForGroup(group, options);
    // Prefer groups that actually map to one of the sheet's options
    const effectiveScore = mappedOption ? hits + 10 : hits;
    if (effectiveScore > bestHits) {
      bestHits = effectiveScore;
      bestGroup = group;
      bestMappedOption = mappedOption;
    }
  }

  if (bestMappedOption) return bestMappedOption;
  if (bestGroup && !isStrictDropdown) return bestGroup.category;

  return '';
}

function cleanDescription(text: string, removals: Array<string | null>): string {
  let out = text;
  for (const part of removals) {
    if (!part) continue;
    out = out.replace(part, ' ');
  }
  out = out
    .replace(/\b(paid|spent|bought|for|at|on|via|using|by|rs\.?|inr|rupees?)\b/gi, ' ')
    .replace(/^[,\s\-:]+|[,\s\-:]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!out) return '';
  return out.charAt(0).toUpperCase() + out.slice(1);
}

function splitSegments(rawText: string): string[] {
  const parts = rawText
    .split(/(?:\n|;|\s+\band\b\s+|,\s*(?=[a-zA-Z₹$€£]))/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // Only keep split if multiple parts look like they have numbers (amounts)
  const withNumbers = parts.filter((p) => /\d/.test(p));
  if (parts.length > 1 && withNumbers.length >= 2) {
    return parts;
  }
  return [rawText.trim()];
}

export function parseQuickExpenseText(
  rawText: string,
  sheet: ParsedSheet,
  options?: { preserveDateIfMissing?: boolean }
): ParsedQuickEntry[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const globalDate = extractDateFromText(trimmed);
  const segments = splitSegments(trimmed);

  const visibleCols = getVisibleColumns(sheet);
  const dateCol = visibleCols.find((c) => c.type === 'date')?.index ?? null;
  const amountCol = visibleCols.find((c) => c.type === 'number')?.index ?? null;
  const paymentCol =
    visibleCols.find((c) =>
      /\b(payment|mode|method|paid\s*via|account)\b/i.test(c.name)
    )?.index ?? null;
  const categoryCol =
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        c.index !== paymentCol &&
        /\btype\b/i.test(c.name)
    )?.index ??
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        c.index !== paymentCol &&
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
        c.index !== paymentCol &&
        c.index !== categoryCol &&
        (/\b(desc|description|item|note|memo|detail|particular|merchant|vendor|name)\b/i.test(
          c.name
        ) ||
          c.type === 'text')
    )?.index ??
    visibleCols.find(
      (c) =>
        c.index !== dateCol &&
        c.index !== amountCol &&
        c.index !== paymentCol &&
        c.index !== categoryCol
    )?.index ??
    null;

  return segments.map((segment) => {
    const values = sheet.columns.map(() => '');
    const segDate = extractDateFromText(segment);
    const explicitDate = segDate.iso ?? globalDate.iso;
    const resolvedDate =
      explicitDate ?? (options?.preserveDateIfMissing ? '' : getTodayIso());
    const { amount, matched: amountMatch } = extractAmountFromText(segment);

    const paymentInfo =
      paymentCol !== null
        ? detectPaymentMethod(
            segment,
            sheet.columns[paymentCol]?.suggestions ?? []
          )
        : { value: '', matched: null };

    const category =
      categoryCol !== null
        ? detectCategoryFromText(segment, sheet, categoryCol, descriptionCol)
        : '';

    const description = cleanDescription(segment, [
      segDate.matched,
      amountMatch,
      paymentInfo.matched,
    ]);

    if (dateCol !== null && resolvedDate) values[dateCol] = resolvedDate;
    if (amountCol !== null) values[amountCol] = amount;
    if (paymentCol !== null) values[paymentCol] = paymentInfo.value;
    if (categoryCol !== null) values[categoryCol] = category;
    if (descriptionCol !== null) {
      values[descriptionCol] = description || category || segment;
    } else if (categoryCol !== null && !values[categoryCol]) {
      values[categoryCol] = description || segment;
    }

    const noteParts: string[] = [];
    if (!amount) noteParts.push('Add amount manually');
    if (categoryCol !== null && !category) noteParts.push('Pick category');

    return {
      values,
      note:
        noteParts.length > 0
          ? `${noteParts.join(' · ')} before adding.`
          : 'Parsed locally in your browser — review before adding.',
    };
  });
}
