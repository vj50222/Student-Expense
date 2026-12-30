import * as XLSX from 'xlsx';

/**
 * Extracts column-level list Data Validations from both legacy BIFF8 (.xls)
 * and modern OOXML (.xlsx / .xlsm) workbooks entirely in the browser.
 *
 * Returned shape:
 *   { [sheetName]: { [excelColIndex0Based]: string[] } }
 */
export type WorkbookListValidations = Record<string, Record<number, string[]>>;

const MAX_OPTIONS = 250;
const MAX_RANGE_CELLS = 500;

function uniquePreserveOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

function unquoteSheetName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    const code = upper.charCodeAt(i);
    if (code < 65 || code > 90) return -1;
    idx = idx * 26 + (code - 64);
  }
  return idx - 1;
}

function getWorksheetCellText(ws: XLSX.WorkSheet, r: number, c: number): string {
  const addr = XLSX.utils.encode_cell({ r, c });
  const cell = ws[addr] as XLSX.CellObject | undefined;
  if (!cell) return '';
  if (cell.w !== undefined && cell.w !== null) return String(cell.w).trim();
  if (cell.v !== undefined && cell.v !== null) return String(cell.v).trim();
  return '';
}

function readRangeValues(
  wb: XLSX.WorkBook,
  sheetName: string,
  r1: number,
  c1: number,
  r2: number,
  c2: number
): string[] {
  const ws = wb.Sheets[sheetName];
  if (!ws) return [];

  // Clamp full-column references (e.g. A:A or $E$1:$E$1048576) to sheet bounds
  const ref = ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null;
  const startR = Math.max(0, Math.min(r1, r2));
  const startC = Math.max(0, Math.min(c1, c2));
  const rawEndR = Math.max(r1, r2);
  const rawEndC = Math.max(c1, c2);
  const endR = ref ? Math.min(rawEndR, ref.e.r) : Math.min(rawEndR, startR + MAX_RANGE_CELLS);
  const endC = ref ? Math.min(rawEndC, ref.e.c) : Math.min(rawEndC, startC + 10);

  const out: string[] = [];
  let visited = 0;
  for (let c = startC; c <= endC && visited < MAX_RANGE_CELLS; c++) {
    for (let r = startR; r <= endR && visited < MAX_RANGE_CELLS; r++) {
      visited++;
      const text = getWorksheetCellText(ws, r, c);
      if (text) out.push(text);
    }
  }
  return uniquePreserveOrder(out);
}

function splitInlineList(raw: string): string[] {
  let cleaned = raw;
  // BIFF8 inline lists separate entries with NUL bytes (\0)
  if (cleaned.includes('\0')) {
    return uniquePreserveOrder(cleaned.split('\0'));
  }
  if (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length >= 2) {
    cleaned = cleaned.slice(1, -1);
  }
  // Support quoted CSV entries or simple comma-separated entries
  const items: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '"') {
      if (inQuotes && cleaned[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      items.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  items.push(current);
  return uniquePreserveOrder(items);
}

function resolveFormulaString(
  rawFormula: string,
  currentSheetName: string,
  wb: XLSX.WorkBook,
  depth = 0
): string[] {
  if (depth > 2) return [];
  const formula = rawFormula.trim();
  if (!formula) return [];

  // Inline literal list: "Cash,Card,UPI"
  if (formula.startsWith('"') && formula.endsWith('"')) {
    return splitInlineList(formula);
  }

  const stripped = formula.startsWith('=') ? formula.slice(1).trim() : formula;

  // Named range lookup in wb.Workbook.Names
  const definedNames = wb.Workbook?.Names ?? [];
  const named = definedNames.find(
    (n) =>
      n.Name &&
      n.Name.toLowerCase() === stripped.toLowerCase() &&
      n.Ref
  );
  if (named?.Ref) {
    return resolveFormulaString(named.Ref, currentSheetName, wb, depth + 1);
  }

  // Range reference with optional sheet name:
  // e.g. Lists!$A$2:$A$20, 'My Sheet'!$A$2:$A$20, $E$2:$E$15, E:E
  const bangIdx = stripped.lastIndexOf('!');
  let targetSheet = currentSheetName;
  let addrPart = stripped;

  if (bangIdx !== -1) {
    targetSheet = unquoteSheetName(stripped.slice(0, bangIdx));
    addrPart = stripped.slice(bangIdx + 1).trim();
  }

  if (!wb.Sheets[targetSheet]) {
    const matchedName = wb.SheetNames.find(
      (n) => n.toLowerCase() === targetSheet.toLowerCase()
    );
    if (matchedName) targetSheet = matchedName;
    else return [];
  }

  // Match full column range like $E:$E or E:E
  const fullColMatch = addrPart.match(/^\$?([A-Za-z]+):\$?([A-Za-z]+)$/);
  if (fullColMatch) {
    const c1 = colLettersToIndex(fullColMatch[1]);
    const c2 = colLettersToIndex(fullColMatch[2]);
    if (c1 >= 0 && c2 >= 0) {
      return readRangeValues(wb, targetSheet, 1, c1, MAX_RANGE_CELLS, c2);
    }
  }

  // Match standard A1:B10 or single cell A1
  const cleanAddr = addrPart.replace(/\$/g, '');
  if (/^[A-Za-z]+\d+(:[A-Za-z]+\d+)?$/.test(cleanAddr)) {
    try {
      const range = XLSX.utils.decode_range(cleanAddr);
      return readRangeValues(
        wb,
        targetSheet,
        range.s.r,
        range.s.c,
        range.e.r,
        range.e.c
      );
    } catch {
      return [];
    }
  }

  // Fallback: unquoted comma list
  if (stripped.includes(',')) {
    return splitInlineList(stripped);
  }

  return [];
}

function recordValidationColumns(
  target: WorkbookListValidations,
  sheetName: string,
  colStart: number,
  colEnd: number,
  options: string[]
) {
  if (options.length === 0) return;
  if (!target[sheetName]) target[sheetName] = {};
  const lo = Math.max(0, Math.min(colStart, colEnd));
  const hi = Math.min(lo + 20, Math.max(colStart, colEnd));
  for (let c = lo; c <= hi; c++) {
    const existing = target[sheetName][c];
    if (!existing || existing.length < options.length) {
      target[sheetName][c] = options;
    }
  }
}

function applySqrefRanges(
  target: WorkbookListValidations,
  sheetName: string,
  sqref: string,
  options: string[]
) {
  if (options.length === 0 || !sqref.trim()) return;
  const parts = sqref.trim().split(/[\s,]+/);
  for (const part of parts) {
    const cleaned = part.replace(/\$/g, '');
    const fullColMatch = cleaned.match(/^([A-Za-z]+):([A-Za-z]+)$/);
    if (fullColMatch) {
      const c1 = colLettersToIndex(fullColMatch[1]);
      const c2 = colLettersToIndex(fullColMatch[2]);
      if (c1 >= 0 && c2 >= 0) {
        recordValidationColumns(target, sheetName, c1, c2, options);
      }
      continue;
    }
    const singleColMatch = cleaned.match(/^([A-Za-z]+)$/);
    if (singleColMatch) {
      const c = colLettersToIndex(singleColMatch[1]);
      if (c >= 0) recordValidationColumns(target, sheetName, c, c, options);
      continue;
    }
    if (/^[A-Za-z]+\d+(:[A-Za-z]+\d+)?$/.test(cleaned)) {
      try {
        const range = XLSX.utils.decode_range(cleaned);
        // Ignore validations applied solely to a single header cell in row 1
        if (range.s.r === 0 && range.e.r === 0) continue;
        recordValidationColumns(target, sheetName, range.s.c, range.e.c, options);
      } catch {
        // skip invalid sqref token
      }
    }
  }
}

// ---------------------------------------------------------------------------
// OOXML (.xlsx / .xlsm) parser using XLSX.CFB zip reader + DOMParser
// ---------------------------------------------------------------------------

interface CfbEntry {
  content?: Uint8Array | number[] | null;
}

interface CfbContainer {
  FullPaths: string[];
  FileIndex: (CfbEntry | null | undefined)[];
}

function normalizeZipPath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^Root Entry\//, '');
}

function decodeEntryUtf8(entry: CfbEntry | null | undefined): string | null {
  if (!entry || !entry.content) return null;
  const bytes =
    entry.content instanceof Uint8Array
      ? entry.content
      : new Uint8Array(entry.content as number[]);
  try {
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return null;
  }
}

function findZipEntry(
  cfb: CfbContainer,
  targetPath: string
): CfbEntry | null {
  const normalized = normalizeZipPath(targetPath).toLowerCase();
  for (let i = 0; i < cfb.FullPaths.length; i++) {
    const p = normalizeZipPath(cfb.FullPaths[i]).toLowerCase();
    if (p === normalized || p.endsWith(`/${normalized}`)) {
      return cfb.FileIndex[i] ?? null;
    }
  }
  return null;
}

function extractXlsxListValidations(
  cfb: CfbContainer,
  wb: XLSX.WorkBook
): WorkbookListValidations {
  const result: WorkbookListValidations = {};
  if (typeof DOMParser === 'undefined') return result;

  const workbookXml = decodeEntryUtf8(findZipEntry(cfb, 'xl/workbook.xml'));
  const relsXml = decodeEntryUtf8(findZipEntry(cfb, 'xl/_rels/workbook.xml.rels'));
  if (!workbookXml) return result;

  const parser = new DOMParser();
  const relMap = new Map<string, string>();
  if (relsXml) {
    const relsDoc = parser.parseFromString(relsXml, 'application/xml');
    const relEls = Array.from(relsDoc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'Relationship'
    );
    for (const el of relEls) {
      const id = el.getAttribute('Id');
      const target = el.getAttribute('Target');
      if (id && target) {
        const cleaned = target.replace(/^\/+/, '');
        relMap.set(id, cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`);
      }
    }
  }

  const wbDoc = parser.parseFromString(workbookXml, 'application/xml');
  const sheetEls = Array.from(wbDoc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'sheet'
  );

  for (let i = 0; i < sheetEls.length; i++) {
    const sheetEl = sheetEls[i];
    const sheetName = sheetEl.getAttribute('name') || wb.SheetNames[i];
    if (!sheetName) continue;
    const rid =
      sheetEl.getAttribute('r:id') ||
      sheetEl.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id'
      );
    const sheetPath = (rid && relMap.get(rid)) || `xl/worksheets/sheet${i + 1}.xml`;
    const sheetXml = decodeEntryUtf8(findZipEntry(cfb, sheetPath));
    if (!sheetXml) continue;

    const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
    const allEls = Array.from(sheetDoc.getElementsByTagName('*'));
    const dvEls = allEls.filter((el) => el.localName === 'dataValidation');

    for (const dv of dvEls) {
      const dvType = (dv.getAttribute('type') || '').toLowerCase();
      if (dvType !== 'list') continue;

      let sqref = dv.getAttribute('sqref') || '';
      let formula = '';

      for (const child of Array.from(dv.getElementsByTagName('*'))) {
        if (child.localName === 'formula1' && !formula) {
          const nestedF = Array.from(child.getElementsByTagName('*')).find(
            (n) => n.localName === 'f'
          );
          formula = (nestedF?.textContent ?? child.textContent ?? '').trim();
        } else if (child.localName === 'sqref' && !sqref) {
          sqref = (child.textContent ?? '').trim();
        }
      }

      if (!formula || !sqref) continue;
      const options = resolveFormulaString(formula, sheetName, wb);
      applySqrefRanges(result, sheetName, sqref, options);
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// BIFF8 (.xls) binary record parser for DV (0x01BE) records
// ---------------------------------------------------------------------------

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function decodeLatin1(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeUtf16Le(bytes: Uint8Array, offset: number, charCount: number): string {
  let out = '';
  for (let i = 0; i < charCount; i++) {
    const pos = offset + i * 2;
    if (pos + 1 >= bytes.length) break;
    out += String.fromCharCode(readU16(bytes, pos));
  }
  return out;
}

function readShortXLUnicodeString(
  bytes: Uint8Array,
  offset: number
): { value: string; nextOffset: number } | null {
  if (offset + 2 > bytes.length) return null;
  const cch = bytes[offset];
  const fHighByte = bytes[offset + 1] & 0x01;
  const start = offset + 2;
  const byteLen = fHighByte ? cch * 2 : cch;
  if (start + byteLen > bytes.length) return null;
  const value = fHighByte
    ? decodeUtf16Le(bytes, start, cch)
    : decodeLatin1(bytes, start, cch);
  return { value, nextOffset: start + byteLen };
}

function readXLUnicodeString(
  bytes: Uint8Array,
  offset: number
): { value: string; nextOffset: number } | null {
  if (offset + 3 > bytes.length) return null;
  const cch = readU16(bytes, offset);
  const fHighByte = bytes[offset + 2] & 0x01;
  const start = offset + 3;
  const byteLen = fHighByte ? cch * 2 : cch;
  if (start + byteLen > bytes.length) return null;
  const value = fHighByte
    ? decodeUtf16Le(bytes, start, cch)
    : decodeLatin1(bytes, start, cch);
  return { value, nextOffset: start + byteLen };
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  if (chunks.length === 1) return chunks[0];
  let total = 0;
  for (const ch of chunks) total += ch.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

interface BiffRecord {
  opcode: number;
  offset: number;
  data: Uint8Array;
}

function readBiffRecords(stream: Uint8Array): BiffRecord[] {
  const records: BiffRecord[] = [];
  let pos = 0;
  while (pos + 4 <= stream.length) {
    const opcode = readU16(stream, pos);
    const len = readU16(stream, pos + 2);
    const start = pos + 4;
    const end = Math.min(stream.length, start + len);
    records.push({
      opcode,
      offset: pos,
      data: stream.subarray(start, end),
    });
    pos = end;
  }
  return records;
}

function extractBiff8ListValidations(
  cfb: CfbContainer,
  wb: XLSX.WorkBook
): WorkbookListValidations {
  const result: WorkbookListValidations = {};
  const wbEntry =
    XLSX.CFB.find(cfb as Parameters<typeof XLSX.CFB.find>[0], '/Workbook') ||
    XLSX.CFB.find(cfb as Parameters<typeof XLSX.CFB.find>[0], 'Workbook') ||
    XLSX.CFB.find(cfb as Parameters<typeof XLSX.CFB.find>[0], '/Book') ||
    XLSX.CFB.find(cfb as Parameters<typeof XLSX.CFB.find>[0], 'Book');
  if (!wbEntry || !wbEntry.content) return result;

  const stream =
    wbEntry.content instanceof Uint8Array
      ? wbEntry.content
      : new Uint8Array(wbEntry.content as number[]);

  const records = readBiffRecords(stream);

  const sheetOffsetToName = new Map<number, string>();
  const sheetNamesInOrder: string[] = [];
  const supBooks: { isSelf: boolean; cTab: number }[] = [];
  const externSheets: { iSupBook: number; itabFirst: number; itabLast: number }[] = [];
  const definedNames: { name: string; rgce: Uint8Array }[] = [];

  // Pass 1: Gather globals (BOUNDSHEET, SUPBOOK, EXTERNSHEET, NAME)
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (rec.opcode === 0x0085 && rec.data.length >= 8) {
      // BOUNDSHEET
      const lbPlyPos = readU32(rec.data, 0);
      const parsedName = readShortXLUnicodeString(rec.data, 6);
      if (parsedName) {
        sheetOffsetToName.set(lbPlyPos, parsedName.value);
        sheetNamesInOrder.push(parsedName.value);
      }
    } else if (rec.opcode === 0x01ae && rec.data.length >= 4) {
      // SUPBOOK
      const cTab = readU16(rec.data, 0);
      const virtPath = readU16(rec.data, 2);
      supBooks.push({ isSelf: virtPath === 0x0401, cTab });
    } else if (rec.opcode === 0x0017 && rec.data.length >= 2) {
      // EXTERNSHEET
      const cXti = readU16(rec.data, 0);
      for (let j = 0; j < cXti; j++) {
        const off = 2 + j * 6;
        if (off + 6 > rec.data.length) break;
        externSheets.push({
          iSupBook: readU16(rec.data, off),
          itabFirst: readU16(rec.data, off + 2),
          itabLast: readU16(rec.data, off + 4),
        });
      }
    } else if (rec.opcode === 0x0018 && rec.data.length >= 15) {
      // NAME / DEFINEDNAME
      const cchName = rec.data[3];
      const cce = readU16(rec.data, 4);
      const nameParsed = (() => {
        if (14 + 1 > rec.data.length) return null;
        const fHighByte = rec.data[14] & 0x01;
        const byteLen = fHighByte ? cchName * 2 : cchName;
        if (15 + byteLen > rec.data.length) return null;
        return {
          name: fHighByte
            ? decodeUtf16Le(rec.data, 15, cchName)
            : decodeLatin1(rec.data, 15, cchName),
          rgceStart: 15 + byteLen,
        };
      })();
      if (nameParsed && nameParsed.rgceStart + cce <= rec.data.length) {
        definedNames.push({
          name: nameParsed.name,
          rgce: rec.data.subarray(nameParsed.rgceStart, nameParsed.rgceStart + cce),
        });
      }
    }
  }

  const resolveIxtiSheetName = (ixti: number, fallback: string): string | null => {
    const xti = externSheets[ixti];
    if (!xti) return fallback;
    const sb = supBooks[xti.iSupBook];
    if (sb && !sb.isSelf) return null;
    const sheetIdx = xti.itabFirst;
    if (sheetIdx < sheetNamesInOrder.length) return sheetNamesInOrder[sheetIdx];
    if (sheetIdx < wb.SheetNames.length) return wb.SheetNames[sheetIdx];
    return fallback;
  };

  const evaluateRgceToOptions = (
    rgce: Uint8Array,
    currentSheet: string,
    depth = 0
  ): string[] => {
    if (depth > 2 || rgce.length === 0) return [];
    let pos = 0;
    // Skip leading PtgParen (0x15) if present
    while (pos < rgce.length && rgce[pos] === 0x15) pos++;
    if (pos >= rgce.length) return [];

    const ptg = rgce[pos];

    // PtgStr (0x17) — literal inline list
    if (ptg === 0x17) {
      const str = readShortXLUnicodeString(rgce, pos + 1);
      if (str) return splitInlineList(str.value);
    }

    // PtgArea (0x25, 0x45, 0x65) — same-sheet cell range
    if ((ptg === 0x25 || ptg === 0x45 || ptg === 0x65) && pos + 9 <= rgce.length) {
      const rwFirst = readU16(rgce, pos + 1);
      const rwLast = readU16(rgce, pos + 3);
      const colFirst = readU16(rgce, pos + 5) & 0x3fff;
      const colLast = readU16(rgce, pos + 7) & 0x3fff;
      return readRangeValues(wb, currentSheet, rwFirst, colFirst, rwLast, colLast);
    }

    // PtgArea3d (0x3B, 0x5B, 0x7B) — cross-sheet cell range
    if ((ptg === 0x3b || ptg === 0x5b || ptg === 0x7b) && pos + 11 <= rgce.length) {
      const ixti = readU16(rgce, pos + 1);
      const rwFirst = readU16(rgce, pos + 3);
      const rwLast = readU16(rgce, pos + 5);
      const colFirst = readU16(rgce, pos + 7) & 0x3fff;
      const colLast = readU16(rgce, pos + 9) & 0x3fff;
      const targetSheet = resolveIxtiSheetName(ixti, currentSheet);
      if (!targetSheet) return [];
      return readRangeValues(wb, targetSheet, rwFirst, colFirst, rwLast, colLast);
    }

    // PtgRef (0x24, 0x44, 0x64) — single cell same sheet
    if ((ptg === 0x24 || ptg === 0x44 || ptg === 0x64) && pos + 5 <= rgce.length) {
      const rw = readU16(rgce, pos + 1);
      const col = readU16(rgce, pos + 3) & 0x3fff;
      return readRangeValues(wb, currentSheet, rw, col, rw, col);
    }

    // PtgRef3d (0x3A, 0x5A, 0x7A) — single cell cross sheet
    if ((ptg === 0x3a || ptg === 0x5a || ptg === 0x7a) && pos + 7 <= rgce.length) {
      const ixti = readU16(rgce, pos + 1);
      const rw = readU16(rgce, pos + 3);
      const col = readU16(rgce, pos + 5) & 0x3fff;
      const targetSheet = resolveIxtiSheetName(ixti, currentSheet);
      if (!targetSheet) return [];
      return readRangeValues(wb, targetSheet, rw, col, rw, col);
    }

    // PtgName (0x23, 0x43, 0x63) — 1-based defined name index
    if ((ptg === 0x23 || ptg === 0x43 || ptg === 0x63) && pos + 5 <= rgce.length) {
      const nameIdx = readU16(rgce, pos + 1) - 1;
      const def = definedNames[nameIdx];
      if (def) {
        const vals = evaluateRgceToOptions(def.rgce, currentSheet, depth + 1);
        if (vals.length > 0) return vals;
        const wbName = wb.Workbook?.Names?.find(
          (n) => n.Name?.toLowerCase() === def.name.toLowerCase()
        );
        if (wbName?.Ref) {
          return resolveFormulaString(wbName.Ref, currentSheet, wb);
        }
      }
    }

    // PtgNameX (0x39, 0x59, 0x79)
    if ((ptg === 0x39 || ptg === 0x59 || ptg === 0x79) && pos + 7 <= rgce.length) {
      const nameIdx = readU16(rgce, pos + 3) - 1;
      const def = definedNames[nameIdx];
      if (def) {
        return evaluateRgceToOptions(def.rgce, currentSheet, depth + 1);
      }
    }

    return [];
  };

  // Pass 2: Walk worksheets and parse DV (0x01BE) records (including CONTINUE chunks)
  let currentSheet: string | null = null;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (rec.opcode === 0x0809 && rec.data.length >= 4) {
      // BOF
      const dt = readU16(rec.data, 2);
      if (dt === 0x0010) {
        currentSheet = sheetOffsetToName.get(rec.offset) ?? null;
      } else {
        currentSheet = null;
      }
      continue;
    }

    if (rec.opcode === 0x000a) {
      // EOF
      currentSheet = null;
      continue;
    }

    if (rec.opcode === 0x01be && currentSheet) {
      const chunks: Uint8Array[] = [rec.data];
      while (i + 1 < records.length && records[i + 1].opcode === 0x003c) {
        i++;
        chunks.push(records[i].data);
      }
      const data = concatBytes(chunks);
      if (data.length < 18) continue;

      const flags = readU32(data, 0);
      const valType = flags & 0x0f;
      if (valType !== 3) continue; // 3 = List validation

      let p = 4;
      const promptTitle = readXLUnicodeString(data, p);
      if (!promptTitle) continue;
      p = promptTitle.nextOffset;

      const errorTitle = readXLUnicodeString(data, p);
      if (!errorTitle) continue;
      p = errorTitle.nextOffset;

      const prompt = readXLUnicodeString(data, p);
      if (!prompt) continue;
      p = prompt.nextOffset;

      const error = readXLUnicodeString(data, p);
      if (!error) continue;
      p = error.nextOffset;

      if (p + 4 > data.length) continue;
      const cbFmla1 = readU16(data, p);
      p += 4; // skip cbFmla1 + reserved(2)
      if (p + cbFmla1 > data.length) continue;
      const rgce1 = data.subarray(p, p + cbFmla1);
      p += cbFmla1;

      if (p + 4 > data.length) continue;
      const cbFmla2 = readU16(data, p);
      p += 4 + cbFmla2; // skip formula2

      if (p + 2 > data.length) continue;
      const cref = readU16(data, p);
      p += 2;

      const options = evaluateRgceToOptions(rgce1, currentSheet);
      if (options.length === 0) continue;

      for (let rIdx = 0; rIdx < cref; rIdx++) {
        if (p + 8 > data.length) break;
        const rwFirst = readU16(data, p);
        const rwLast = readU16(data, p + 2);
        const colFirst = readU16(data, p + 4);
        const colLast = readU16(data, p + 6);
        p += 8;

        // Ignore validations placed exclusively on the header row (row 0)
        if (rwFirst === 0 && rwLast === 0) continue;
        recordValidationColumns(result, currentSheet, colFirst, colLast, options);
      }
    }
  }

  return result;
}

export function extractWorkbookListValidations(
  buffer: ArrayBuffer,
  wb: XLSX.WorkBook
): WorkbookListValidations {
  try {
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4) return {};

    const cfb = XLSX.CFB.read(bytes, { type: 'array' });
    const hasWorkbookStream =
      Boolean(XLSX.CFB.find(cfb, '/Workbook')) ||
      Boolean(XLSX.CFB.find(cfb, 'Workbook')) ||
      Boolean(XLSX.CFB.find(cfb, '/Book')) ||
      Boolean(XLSX.CFB.find(cfb, 'Book'));

    if (hasWorkbookStream) {
      return extractBiff8ListValidations(cfb, wb);
    }

    if (findZipEntry(cfb, 'xl/workbook.xml')) {
      return extractXlsxListValidations(cfb, wb);
    }
  } catch {
    // Non-fatal: fall back gracefully for CSV or unusual formats
  }
  return {};
}
