import { FundClassification, MONTH_NAMES } from '../types/reconciliation';

const SPANISH_MONTH_MAP: Record<string, number> = {
  enero: 1,
  ene: 1,
  jan: 1,
  january: 1,
  febrero: 2,
  feb: 2,
  february: 2,
  marzo: 3,
  mar: 3,
  march: 3,
  abril: 4,
  abr: 4,
  apr: 4,
  april: 4,
  mayo: 5,
  may: 5,
  junio: 6,
  jun: 6,
  june: 6,
  julio: 7,
  jul: 7,
  july: 7,
  agosto: 8,
  ago: 8,
  aug: 8,
  august: 8,
  septiembre: 9,
  setiembre: 9,
  sep: 9,
  sept: 9,
  september: 9,
  octubre: 10,
  oct: 10,
  october: 10,
  noviembre: 11,
  nov: 11,
  november: 11,
  diciembre: 12,
  dic: 12,
  dec: 12,
  december: 12,
};

export function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeHeader(value: unknown): string {
  return stripAccents(String(value ?? ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface ParsedAmount {
  value: number; // Always positive rounded integer CLP
  signed: number; // Original sign preserved
  isNegative: boolean;
}

/**
 * Parses Chilean/international monetary strings & Excel numbers into exact integer CLP.
 * Supports: "$ 6.000.000", "6.000.000", "-6.000.000", "(6.000.000)", "$6,000,000.00", "6.000.000,00"
 */
export function parseClpAmount(raw: unknown): ParsedAmount | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    const rounded = Math.round(raw);
    return {
      value: Math.abs(rounded),
      signed: rounded,
      isNegative: rounded < 0,
    };
  }

  let text = String(raw).trim();
  if (!text || text === '-' || text === '—' || text === 'N/A' || text === 'null') {
    return null;
  }

  let isNegative = false;
  if (text.startsWith('(') && text.endsWith(')')) {
    isNegative = true;
    text = text.slice(1, -1).trim();
  }
  if (text.includes('-')) {
    isNegative = true;
  }

  // Strip currency symbols, letters, whitespace, signs
  const cleaned = text.replace(/[$€£CLPclp\s+-]/g, '');
  if (!cleaned || !/\d/.test(cleaned)) return null;

  const dotCount = (cleaned.match(/\./g) || []).length;
  const commaCount = (cleaned.match(/,/g) || []).length;

  let normalizedNumberStr = cleaned;

  if (dotCount > 0 && commaCount > 0) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      normalizedNumberStr = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalizedNumberStr = cleaned.replace(/,/g, '');
    }
  } else if (dotCount > 0) {
    const parts = cleaned.split('.');
    const lastPart = parts[parts.length - 1];
    if (dotCount > 1 || lastPart.length === 3) {
      normalizedNumberStr = cleaned.replace(/\./g, '');
    } else {
      normalizedNumberStr = cleaned;
    }
  } else if (commaCount > 0) {
    const parts = cleaned.split(',');
    const lastPart = parts[parts.length - 1];
    if (commaCount > 1 || lastPart.length === 3) {
      normalizedNumberStr = cleaned.replace(/,/g, '');
    } else {
      normalizedNumberStr = cleaned.replace(',', '.');
    }
  }

  const parsed = Number(normalizedNumberStr);
  if (!Number.isFinite(parsed)) return null;

  const absRounded = Math.round(Math.abs(parsed));
  const signed = isNegative ? -absRounded : absRounded;

  return {
    value: absRounded,
    signed,
    isNegative: signed < 0,
  };
}

export interface ParsedDate {
  iso: string; // YYYY-MM-DD
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  inferredYear: boolean;
}

function makeDate(
  year: number,
  month: number,
  day: number,
  inferredYear = false
): ParsedDate | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return { iso: `${year}-${mm}-${dd}`, year, month, day, inferredYear };
}

/**
 * Parses Excel serial numbers, JS Dates, DD/MM/YYYY, DD-MM-YYYY, DD/MM, YYYY-MM-DD, "20 ene 2026".
 * Uses `fallbackYear` ONLY when the input date has no year component (e.g. Chilean bank "20/01").
 */
export function parseDateValue(
  raw: unknown,
  fallbackYear = new Date().getFullYear()
): ParsedDate | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return makeDate(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate(), false);
  }

  // Excel serial date (days since 1899-12-30).
  // CRITICAL: Always return immediately for numbers so 5-digit amounts (e.g. 95200, 13989)
  // NEVER fall through to string parsing and cause infinite recursion!
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw > 25000 && raw < 80000) {
      const excelEpochUtc = Date.UTC(1899, 11, 30);
      const wholeDays = Math.floor(raw + 1e-6);
      const date = new Date(excelEpochUtc + wholeDays * 86_400_000);
      return makeDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), false);
    }
    return null;
  }

  const text = stripAccents(String(raw).trim()).toLowerCase();
  if (!text) return null;

  // Numeric string representing Excel serial (only in valid Excel date range 25001..79999)
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    if (serial > 25000 && serial < 80000) {
      return parseDateValue(serial, fallbackYear);
    }
    return null;
  }

  // ISO YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return makeDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]), false);
  }

  // Chilean DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (with optional time)
  const clMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (clMatch) {
    const day = Number(clMatch[1]);
    const month = Number(clMatch[2]);
    let year = Number(clMatch[3]);
    if (year < 100) year += 2000;
    return makeDate(year, month, day, false);
  }

  // DD/MM (without year, common in Chilean bank statements!)
  const shortClMatch = text.match(/^(\d{1,2})[-/.](\d{1,2})$/);
  if (shortClMatch) {
    return makeDate(fallbackYear, Number(shortClMatch[2]), Number(shortClMatch[1]), true);
  }

  // Text month: "20 ene 2026" or "20-ene-26" or "20 de enero de 2026" or "20 ene"
  const textMonthMatch = text.match(
    /^(\d{1,2})[\s/-]+(?:de[\s]+)?([a-z]{3,12})(?:[\s/-]+(?:de[\s]+)?(\d{2,4}))?/
  );
  if (textMonthMatch) {
    const day = Number(textMonthMatch[1]);
    const monthKey = textMonthMatch[2];
    const month = SPANISH_MONTH_MAP[monthKey];
    if (month) {
      const hasYear = Boolean(textMonthMatch[3]);
      let year = hasYear ? Number(textMonthMatch[3]) : fallbackYear;
      if (year < 100) year += 2000;
      return makeDate(year, month, day, !hasYear);
    }
  }

  return null;
}

export function detectYearFromText(text: string): number | null {
  const matches = String(text ?? '').match(/(?<!\d)(20[1-3]\d)(?!\d)/g);
  if (!matches || matches.length === 0) return null;
  const counts = new Map<number, number>();
  for (const m of matches) {
    const y = Number(m);
    if (y >= 2015 && y <= 2035) {
      counts.set(y, (counts.get(y) ?? 0) + 1);
    }
  }
  let bestYear: number | null = null;
  let bestCount = 0;
  for (const [y, c] of counts.entries()) {
    if (c > bestCount) {
      bestCount = c;
      bestYear = y;
    }
  }
  return bestYear;
}

/**
 * Infers the predominant audit year from metadata rows, filename, sheetName, and actual full dates in rows.
 */
export function detectPredominantYear(
  previewRows: unknown[][],
  fileName: string,
  sheetName: string,
  sampleRows: Record<string, unknown>[] = []
): number | null {
  const yearVotes = new Map<number, number>();
  const addVote = (y: number | null, weight = 1) => {
    if (y && y >= 2015 && y <= 2035) {
      yearVotes.set(y, (yearVotes.get(y) ?? 0) + weight);
    }
  };

  // Explicit dates in date-like columns (or formatted date strings) have strongest signal.
  // Never treat numeric Monto/Cargo/Folio cells (like 45000) as Excel date serials!
  for (const row of sampleRows.slice(0, 60)) {
    for (const [k, v] of Object.entries(row)) {
      if (k === '__rowNumber') continue;
      const normKey = normalizeHeader(k);
      const isDateCol =
        normKey.includes('fecha') || normKey.includes('date') || normKey.includes('giro');
      if (!isDateCol && typeof v === 'number') continue;
      if (!isDateCol && typeof v === 'string' && !/[-/.]/.test(v)) continue;

      const parsed = parseDateValue(v, 0);
      if (parsed && !parsed.inferredYear && parsed.year >= 2015 && parsed.year <= 2035) {
        addVote(parsed.year, 3);
      }
    }
  }

  // Top metadata rows
  for (const row of previewRows.slice(0, 15)) {
    const line = row.map((c) => String(c ?? '')).join(' ');
    addVote(detectYearFromText(line), 2);
  }

  // Sheet name & file name
  addVote(detectYearFromText(sheetName), 2);
  addVote(detectYearFromText(fileName), 2);

  let best: number | null = null;
  let maxVotes = 0;
  for (const [y, votes] of yearVotes.entries()) {
    if (votes > maxVotes) {
      maxVotes = votes;
      best = y;
    }
  }
  return best;
}

export function daysBetween(isoA: string, isoB: string): number {
  const [yA, mA, dA] = isoA.split('-').map(Number);
  const [yB, mB, dB] = isoB.split('-').map(Number);
  if (!yA || !mA || !dA || !yB || !mB || !dB) return 9999;
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.round(Math.abs(utcA - utcB) / 86_400_000);
}

export function detectMonthNameOnly(label: string): number | null {
  const clean = normalizeHeader(label);
  if (!clean) return null;

  for (const [word, month] of Object.entries(SPANISH_MONTH_MAP)) {
    const re = new RegExp(`(?:^|\\s|_|-|\\d)${word}(?:$|\\s|_|-|\\d)`);
    if (re.test(clean) || clean === word) {
      return month;
    }
  }
  return null;
}

export function detectMonthFromLabel(label: string): number | null {
  const byName = detectMonthNameOnly(label);
  if (byName !== null) return byName;

  const clean = normalizeHeader(label);
  if (!clean) return null;

  // Check patterns like "hoja 1", "sheet 2", "mes 03", "01 2026", "2026 04"
  const explicitMatch = clean.match(/(?:hoja|sheet|mes|cartola|egreso|periodo)\s*0?(\d{1,2})\b/);
  if (explicitMatch) {
    const m = Number(explicitMatch[1]);
    if (m >= 1 && m <= 12) return m;
  }

  const yearMonthMatch = clean.match(/\b(?:19|20)\d{2}\s+0?(\d{1,2})\b/);
  if (yearMonthMatch) {
    const m = Number(yearMonthMatch[1]);
    if (m >= 1 && m <= 12) return m;
  }

  const monthYearMatch = clean.match(/\b0?(\d{1,2})\s+(?:19|20)\d{2}\b/);
  if (monthYearMatch) {
    const m = Number(monthYearMatch[1]);
    if (m >= 1 && m <= 12) return m;
  }

  const standaloneNum = clean.match(/^0?(\d{1,2})$/);
  if (standaloneNum) {
    const m = Number(standaloneNum[1]);
    if (m >= 1 && m <= 12) return m;
  }

  return null;
}

/**
 * Extracts cartola number from top metadata rows.
 * Fix E1: Requires at least one digit (`/\d/`) so titles like "Cartola Histórica" or "Cartola Cuenta"
 * are NEVER falsely captured as cartola numbers!
 */
export function detectCartolaFromMetadata(
  previewRows: unknown[][],
  sheetName: string,
  month: number | null
): string {
  for (let i = 0; i < Math.min(previewRows.length, 15); i++) {
    const line = previewRows[i].map((c) => String(c ?? '').trim()).join(' ');
    const match = line.match(
      /(?:n[°ºo.]?\s*cartola|cartola\s*n[°ºo.]?|cartola)\s*[:#-]?\s*([A-Za-z0-9/_-]{1,24})/i
    );
    if (match && match[1]) {
      const candidate = match[1].trim();
      // Must contain at least one digit (avoids "Histórica", "Cuenta", "Bancaria", "Mensual", etc.)
      if (/\d/.test(candidate)) {
        return candidate;
      }
    }
  }

  if (month && month >= 1 && month <= 12) {
    return `CART-${String(month).padStart(2, '0')}`;
  }

  const cleanSheet = sheetName.trim().slice(0, 14);
  return cleanSheet ? `CART-${cleanSheet.toUpperCase()}` : 'CART-01';
}

/**
 * 3-tier classification:
 * - 'Fondo de Reserva': Patrimonial reserve fund (explicit Fondo de Reserva / FR / Patrimonio, or user-selected overrides)
 * - 'Otros Fondos / Terceros': Other dedicated funds & third-party funds (DAP, Garantías de Mudanza, Siniestros, Fondo Fijo, Indemnización, Seguros Individuales, etc.)
 * - 'Gasto Operacional': Regular common expenses prorated by alícuota (Gasto común, Distribuido, Torre A/B/C/D)
 */
export function classifyExpenseType(
  rawType: unknown,
  concepto = '',
  rawCategoria: unknown = '',
  customFundOverrides?: Record<string, FundClassification>
): {
  tipo: FundClassification;
  tipoOriginal: string;
  esFondoReserva: boolean;
  esOtroFondo: boolean;
} {
  const original = String(rawType ?? '').trim();
  const catStr = String(rawCategoria ?? '').trim();
  const normType = normalizeHeader(original);
  const normCat = normalizeHeader(catStr);
  const normConcepto = normalizeHeader(concepto);

  const displayLabel = original || catStr || 'Gasto Operacional';

  // Honor user chip overrides first (matched by exact label or normalized key)
  if (customFundOverrides) {
    const override =
      customFundOverrides[displayLabel] ??
      customFundOverrides[original] ??
      customFundOverrides[normType];
    if (override) {
      return {
        tipo: override,
        tipoOriginal: displayLabel,
        esFondoReserva: override === 'Fondo de Reserva',
        esOtroFondo: override === 'Otros Fondos / Terceros',
      };
    }
  }

  const matchesFr = (s: string) =>
    /\bfondo\b.*\breserva\b/.test(s) ||
    s === 'fr' ||
    s === 'f reserva' ||
    s === 'fondo reserva' ||
    /\bpatrimoni/.test(s);

  const matchesOtherFund = (s: string) =>
    /\bfondo\b/.test(s) ||
    /\bseguro.*(individual|colectiv)/.test(s) ||
    /\bgarantia/.test(s) ||
    /\bindemnizacion/.test(s) ||
    /\binversion.*\bdap\b/.test(s);

  let tipo: FundClassification = 'Gasto Operacional';

  if (matchesFr(normType) || matchesFr(normCat)) {
    tipo = 'Fondo de Reserva';
  } else if (!normType && !normCat && /\bfondo\b.*\breserva\b/.test(normConcepto)) {
    tipo = 'Fondo de Reserva';
  } else if (matchesOtherFund(normType) || (normCat.startsWith('fondo') && !matchesFr(normCat))) {
    tipo = 'Otros Fondos / Terceros';
  }

  return {
    tipo,
    tipoOriginal: displayLabel,
    esFondoReserva: tipo === 'Fondo de Reserva',
    esOtroFondo: tipo === 'Otros Fondos / Terceros',
  };
}

export function isEarlyJanuaryCarryoverDate(isoDate: string): boolean {
  if (!isoDate || !isoDate.includes('-')) return false;
  const [, mm, dd] = isoDate.split('-').map(Number);
  return mm === 1 && dd >= 1 && dd <= 10;
}

/**
 * Fix C: Identifies annulled / voided / rejected ComunidadFeliz expenses so they don't pollute pending alerts.
 */
export function isAnuladoExpenseStatus(rawStatus: unknown): boolean {
  const norm = normalizeHeader(rawStatus);
  if (!norm) return false;
  return (
    norm.includes('anulad') ||
    norm.includes('eliminad') ||
    norm.includes('rechazad') ||
    norm.includes('reversad') ||
    norm.includes('cancelad') ||
    norm === 'nulo' ||
    norm === 'nula' ||
    norm === 'void'
  );
}

export function isSummaryOrNoiseRow(values: unknown[]): boolean {
  const joined = normalizeHeader(values.map((v) => String(v ?? '')).join(' '));
  if (!joined) return true;

  const summaryMarkers = [
    'total cargos',
    'total abonos',
    'total cheques',
    'total general',
    'total egresos',
    'total movimientos',
    'saldo inicial',
    'saldo final',
    'saldo anterior',
    'saldo disponible',
    'saldo contable',
    'subtotal',
    'resumen de movimientos',
    'resumen periodo',
    'resumen del periodo',
  ];

  return summaryMarkers.some((marker) => joined.includes(marker));
}

export function formatClp(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  return `${sign}$${abs.toLocaleString('es-CL')}`;
}

export function formatDateCl(iso: string): string {
  if (!iso || !iso.includes('-')) return iso || '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function getMonthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? `Mes ${month}`;
}
