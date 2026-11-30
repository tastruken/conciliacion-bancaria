import * as XLSX from 'xlsx';
import {
  BankCharge,
  BankColumnMapping,
  BankEtlStats,
  CfColumnMapping,
  CfEtlStats,
  CfExpense,
  DiscardedRowPreview,
  FundClassification,
  RawSheetData,
  UniqueTipoChip,
} from '../types/reconciliation';
import {
  classifyExpenseType,
  detectCartolaFromMetadata,
  detectMonthFromLabel,
  detectMonthNameOnly,
  detectPredominantYear,
  isAnuladoExpenseStatus,
  isSummaryOrNoiseRow,
  normalizeHeader,
  parseClpAmount,
  parseDateValue,
} from './normalizers';

const BANK_HEADER_KEYWORDS = [
  'fecha',
  'cargo',
  'cargos',
  'abono',
  'abonos',
  'saldo',
  'glosa',
  'descripcion',
  'detalle',
  'cartola',
  'cheque',
  'documento',
  'monto',
  'debito',
  'credito',
];

const CF_HEADER_KEYWORDS = [
  'fecha',
  'giro',
  'egreso',
  'monto',
  'total',
  'valor',
  'concepto',
  'descripcion',
  'glosa',
  'tipo',
  'estado',
  'categoria',
  'fondo',
  'proveedor',
  'beneficiario',
  'folio',
  'documento',
];

type HeaderPattern = { kw: string; weight: number };

const BANK_ROLE_PATTERNS: Record<
  'fecha' | 'cargo' | 'abono' | 'saldo' | 'glosa' | 'numeroCartola' | 'tipoMovimiento',
  HeaderPattern[]
> = {
  fecha: [
    { kw: 'fecha', weight: 10 },
    { kw: 'date', weight: 8 },
    { kw: 'dia', weight: 4 },
  ],
  cargo: [
    { kw: 'cargos', weight: 15 },
    { kw: 'cargo', weight: 14 },
    { kw: 'debito', weight: 12 },
    { kw: 'debe', weight: 10 },
    { kw: 'egreso', weight: 10 },
    { kw: 'giro', weight: 9 },
    { kw: 'cheques y cargos', weight: 15 },
    { kw: 'retiro', weight: 9 },
    { kw: 'monto', weight: 6 },
    { kw: 'importe', weight: 6 },
  ],
  abono: [
    { kw: 'abonos', weight: 15 },
    { kw: 'abono', weight: 14 },
    { kw: 'credito', weight: 12 },
    { kw: 'haber', weight: 10 },
    { kw: 'deposito', weight: 10 },
    { kw: 'ingreso', weight: 9 },
  ],
  saldo: [
    { kw: 'saldo', weight: 15 },
    { kw: 'balance', weight: 10 },
  ],
  glosa: [
    { kw: 'glosa', weight: 15 },
    { kw: 'descripcion', weight: 13 },
    { kw: 'detalle', weight: 11 },
    { kw: 'movimiento', weight: 9 },
    { kw: 'concepto', weight: 8 },
    { kw: 'referencia', weight: 6 },
  ],
  numeroCartola: [
    { kw: 'numero cartola', weight: 16 },
    { kw: 'nro cartola', weight: 16 },
    { kw: 'n cartola', weight: 16 },
    { kw: 'cartola', weight: 14 },
  ],
  tipoMovimiento: [
    { kw: 'tipo movimiento', weight: 14 },
    { kw: 'tipo', weight: 8 },
    { kw: 'dc', weight: 6 },
    { kw: 'signo', weight: 6 },
  ],
};

const CF_ROLE_PATTERNS: Record<
  'fechaGiro' | 'mes' | 'monto' | 'concepto' | 'tipo' | 'categoria' | 'estado' | 'proveedor' | 'folio',
  HeaderPattern[]
> = {
  fechaGiro: [
    { kw: 'fecha giro', weight: 16 },
    { kw: 'fecha pago', weight: 15 },
    { kw: 'fecha egreso', weight: 14 },
    { kw: 'fecha', weight: 10 },
    { kw: 'date', weight: 6 },
  ],
  mes: [
    { kw: 'mes', weight: 16 },
    { kw: 'periodo', weight: 12 },
    { kw: 'month', weight: 10 },
  ],
  monto: [
    { kw: 'monto', weight: 15 },
    { kw: 'total', weight: 12 },
    { kw: 'valor', weight: 11 },
    { kw: 'egreso', weight: 9 },
    { kw: 'importe', weight: 9 },
    { kw: 'pagado', weight: 9 },
  ],
  concepto: [
    { kw: 'concepto', weight: 16 },
    { kw: 'descripcion', weight: 15 },
    { kw: 'glosa', weight: 13 },
    { kw: 'detalle', weight: 12 },
    { kw: 'item', weight: 8 },
  ],
  tipo: [
    { kw: 'con cargo a', weight: 18 },
    { kw: 'tipo', weight: 16 },
    { kw: 'fondo', weight: 14 },
    { kw: 'origen', weight: 11 },
    { kw: 'clasificacion', weight: 12 },
    { kw: 'cuenta', weight: 8 },
  ],
  categoria: [
    { kw: 'categoria', weight: 16 },
    { kw: 'rubro', weight: 12 },
    { kw: 'grupo', weight: 10 },
  ],
  estado: [
    { kw: 'estado', weight: 16 },
    { kw: 'status', weight: 14 },
    { kw: 'situacion', weight: 12 },
    { kw: 'vigencia', weight: 10 },
  ],
  proveedor: [
    { kw: 'proveedor', weight: 16 },
    { kw: 'beneficiario', weight: 15 },
    { kw: 'razon social', weight: 12 },
    { kw: 'pagado a', weight: 12 },
    { kw: 'nombre', weight: 8 },
  ],
  folio: [
    { kw: 'folio', weight: 15 },
    { kw: 'documento', weight: 12 },
    { kw: 'cheque', weight: 12 },
    { kw: 'nro', weight: 10 },
    { kw: 'numero', weight: 9 },
    { kw: 'id egreso', weight: 14 },
    { kw: 'comprobante', weight: 12 },
  ],
};

function detectHeaderRowIndex(rows: unknown[][], kind: 'bank' | 'cf'): number {
  const keywords = kind === 'bank' ? BANK_HEADER_KEYWORDS : CF_HEADER_KEYWORDS;
  let bestRowIdx = 0;
  let bestScore = -1;

  const limit = Math.min(rows.length, 25);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] || [];
    const nonEmptyCells = row
      .map((cell) => normalizeHeader(cell))
      .filter((c) => c.length > 0);
    if (nonEmptyCells.length < 2) continue;

    let score = 0;
    for (const cell of nonEmptyCells) {
      for (const kw of keywords) {
        if (cell === kw) {
          score += 4;
          break;
        } else if (cell.includes(kw)) {
          score += 2;
          break;
        }
      }
    }

    const stringRatio =
      row.filter((c) => typeof c === 'string' && c.trim().length > 0).length /
      Math.max(1, nonEmptyCells.length);
    score += stringRatio * 2;

    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = i;
    }
  }

  return bestRowIdx;
}

function makeUniqueHeaders(rawHeaderRow: unknown[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaderRow.map((cell, idx) => {
    const base = String(cell ?? '').trim() || `Columna_${idx + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

export async function parseExcelFiles(
  files: File[],
  kind: 'bank' | 'cf'
): Promise<RawSheetData[]> {
  const results: RawSheetData[] = [];

  for (const file of files) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
    const fileMonthHint = detectMonthFromLabel(file.name);

    workbook.SheetNames.forEach((sheetName, sheetIndex) => {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) return;

      const aoa = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
      });

      if (aoa.length < 2) return;

      const headerRowIndex = detectHeaderRowIndex(aoa, kind);
      const rawHeaderRow = aoa[headerRowIndex] || [];
      const headers = makeUniqueHeaders(rawHeaderRow);

      const dataRows: Record<string, unknown>[] = [];
      for (let r = headerRowIndex + 1; r < aoa.length; r++) {
        const rawRow = aoa[r] || [];
        const hasAnyValue = rawRow.some((cell) => String(cell ?? '').trim() !== '');
        if (!hasAnyValue) continue;

        const record: Record<string, unknown> = { __rowNumber: r + 1 };
        headers.forEach((h, cIdx) => {
          record[h] = rawRow[cIdx] ?? '';
        });
        dataRows.push(record);
      }

      if (dataRows.length === 0) return;

      const sheetExplicitNameMonth = detectMonthNameOnly(sheetName);
      const sheetMonthHint = detectMonthFromLabel(sheetName);
      const fallbackBySheetIndex =
        workbook.SheetNames.length >= 2 && sheetIndex < 12 ? sheetIndex + 1 : null;
      const detectedMonth =
        sheetExplicitNameMonth ?? fileMonthHint ?? sheetMonthHint ?? fallbackBySheetIndex;

      const previewSlice = aoa.slice(0, Math.min(aoa.length, 15));
      const detectedYear = detectPredominantYear(
        previewSlice,
        file.name,
        sheetName,
        dataRows
      );

      const detectedCartola =
        kind === 'bank'
          ? detectCartolaFromMetadata(aoa.slice(0, headerRowIndex + 1), sheetName, detectedMonth)
          : null;

      results.push({
        id: `${file.name}::${sheetName}::${sheetIndex}`,
        fileName: file.name,
        sheetName,
        sheetIndex,
        included: true,
        detectedMonth,
        detectedYear,
        detectedCartola,
        headerRowIndex,
        headers,
        rows: dataRows,
        rawPreviewRows: aoa.slice(0, Math.min(aoa.length, 8)),
      });
    });
  }

  return results;
}

function pickBestHeader(
  headers: string[],
  patterns: HeaderPattern[],
  exclude: string[] = []
): string {
  let best = '';
  let bestScore = 0;

  for (const h of headers) {
    if (exclude.includes(h)) continue;
    const norm = normalizeHeader(h);
    let score = 0;
    for (const { kw, weight } of patterns) {
      if (norm === kw) score += weight * 2;
      else if (norm.includes(kw)) score += weight;
    }
    if (score > bestScore) {
      bestScore = score;
      best = h;
    }
  }

  return best;
}

export function getUnionHeaders(sheets: RawSheetData[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const s of sheets) {
    if (!s.included) continue;
    for (const h of s.headers) {
      if (!seen.has(h)) {
        seen.add(h);
        ordered.push(h);
      }
    }
  }
  return ordered;
}

export function inferAuditYearFromSheets(
  bankSheets: RawSheetData[],
  cfSheets: RawSheetData[]
): number {
  const votes = new Map<number, number>();
  for (const s of [...cfSheets, ...bankSheets]) {
    if (!s.included || !s.detectedYear) continue;
    votes.set(s.detectedYear, (votes.get(s.detectedYear) ?? 0) + 1);
  }
  let best = new Date().getFullYear();
  let max = 0;
  for (const [y, c] of votes.entries()) {
    if (c > max) {
      max = c;
      best = y;
    }
  }
  return best;
}

export function autoDetectBankMapping(sheets: RawSheetData[]): BankColumnMapping {
  const headers = getUnionHeaders(sheets);

  const fecha = pickBestHeader(headers, BANK_ROLE_PATTERNS.fecha);
  const cargo = pickBestHeader(headers, BANK_ROLE_PATTERNS.cargo, [fecha]);
  const abono = pickBestHeader(headers, BANK_ROLE_PATTERNS.abono, [fecha, cargo]);
  const saldo = pickBestHeader(headers, BANK_ROLE_PATTERNS.saldo, [fecha, cargo, abono]);
  const glosa = pickBestHeader(headers, BANK_ROLE_PATTERNS.glosa, [
    fecha,
    cargo,
    abono,
    saldo,
  ]);
  const numeroCartola = pickBestHeader(headers, BANK_ROLE_PATTERNS.numeroCartola, [
    fecha,
    cargo,
    abono,
    saldo,
    glosa,
  ]);
  const tipoMovimiento = pickBestHeader(headers, BANK_ROLE_PATTERNS.tipoMovimiento, [
    fecha,
    cargo,
    abono,
    saldo,
    glosa,
    numeroCartola,
  ]);

  let signedAmountMode = false;
  if (cargo && !abono && !normalizeHeader(cargo).includes('cargo')) {
    let negCount = 0;
    let posCount = 0;
    for (const s of sheets.filter((sh) => sh.included).slice(0, 3)) {
      for (const row of s.rows.slice(0, 40)) {
        const parsed = parseClpAmount(row[cargo]);
        if (!parsed || parsed.value === 0) continue;
        if (parsed.isNegative) negCount++;
        else posCount++;
      }
    }
    if (negCount > 0 && posCount > 0) {
      signedAmountMode = true;
    }
  }

  return {
    fecha,
    cargo,
    abono,
    saldo,
    glosa,
    numeroCartola,
    tipoMovimiento,
    signedAmountMode,
  };
}

export function autoDetectCfMapping(sheets: RawSheetData[]): CfColumnMapping {
  const headers = getUnionHeaders(sheets);

  const fechaGiro = pickBestHeader(headers, CF_ROLE_PATTERNS.fechaGiro);
  const mes = pickBestHeader(headers, CF_ROLE_PATTERNS.mes, [fechaGiro]);
  const monto = pickBestHeader(headers, CF_ROLE_PATTERNS.monto, [fechaGiro, mes]);
  const concepto = pickBestHeader(headers, CF_ROLE_PATTERNS.concepto, [fechaGiro, mes, monto]);
  const tipo = pickBestHeader(headers, CF_ROLE_PATTERNS.tipo, [fechaGiro, mes, monto, concepto]);
  const categoria = pickBestHeader(headers, CF_ROLE_PATTERNS.categoria, [
    fechaGiro,
    mes,
    monto,
    concepto,
    tipo,
  ]);
  const estado = pickBestHeader(headers, CF_ROLE_PATTERNS.estado, [
    fechaGiro,
    mes,
    monto,
    concepto,
    tipo,
    categoria,
  ]);
  const proveedor = pickBestHeader(headers, CF_ROLE_PATTERNS.proveedor, [
    fechaGiro,
    mes,
    monto,
    concepto,
    tipo,
    categoria,
    estado,
  ]);
  const folio = pickBestHeader(headers, CF_ROLE_PATTERNS.folio, [
    fechaGiro,
    mes,
    monto,
    concepto,
    tipo,
    categoria,
    estado,
    proveedor,
  ]);

  return {
    fechaGiro,
    mes,
    monto,
    concepto,
    tipo,
    categoria,
    estado,
    proveedor,
    folio,
  };
}

/**
 * Fix F: Resolves a mapped column for a specific sheet, supporting heterogeneous headers
 * across sheets (e.g. Sheet 1 says "Cargo", Sheet 2 says "Cargos ($)" or "Débito") via synonym fallback.
 */
function resolveSheetColumn(
  sheetHeaders: string[],
  mappedHeader: string,
  fallbackPatterns?: HeaderPattern[],
  usedColumns: string[] = []
): string {
  if (!mappedHeader) return '';

  // 1. Exact match
  if (sheetHeaders.includes(mappedHeader)) return mappedHeader;

  // 2. Normalized accent/case-insensitive match
  const targetNorm = normalizeHeader(mappedHeader);
  for (const h of sheetHeaders) {
    if (normalizeHeader(h) === targetNorm) return h;
  }

  // 3. Per-sheet synonym fallback (when different monthly sheets name the same column differently!)
  if (fallbackPatterns) {
    const candidate = pickBestHeader(sheetHeaders, fallbackPatterns, usedColumns);
    if (candidate) return candidate;
  }

  return '';
}

/**
 * Extracts ONLY Bank Charges (Cargos), strictly discarding:
 * - Abonos & Saldos
 * - Summary/total rows
 * - Rows without a valid date (Fix B: sent to discardedNoDateRows for auditor review instead of inventing YYYY-MM-01!)
 * - Disabled/unchecked sheets (Fix F)
 */
export function extractBankCharges(
  sheets: RawSheetData[],
  mapping: BankColumnMapping,
  fallbackYear?: number
): { cargos: BankCharge[]; stats: BankEtlStats } {
  const cargos: BankCharge[] = [];
  const fileNames = new Set<string>();
  const monthsSet = new Set<number>();
  const discardedNoDateRows: DiscardedRowPreview[] = [];

  const includedSheets = sheets.filter((s) => s.included);
  const inferredGlobalYear =
    fallbackYear ??
    includedSheets.find((s) => s.detectedYear !== null)?.detectedYear ??
    new Date().getFullYear();

  let totalRowsScanned = 0;
  let validCargosAmount = 0;
  let discardedAbonosCount = 0;
  let discardedAbonosAmount = 0;
  let discardedOtherRowsCount = 0;

  let seq = 1;

  for (const sheet of includedSheets) {
    fileNames.add(sheet.fileName);
    const sheetYear = fallbackYear ?? sheet.detectedYear ?? inferredGlobalYear;

    // Resolve per-sheet columns with synonym fallback (Fix F)
    const used: string[] = [];
    const colFecha = resolveSheetColumn(sheet.headers, mapping.fecha, BANK_ROLE_PATTERNS.fecha, used);
    if (colFecha) used.push(colFecha);
    const colCargo = resolveSheetColumn(sheet.headers, mapping.cargo, BANK_ROLE_PATTERNS.cargo, used);
    if (colCargo) used.push(colCargo);
    const colAbono = resolveSheetColumn(sheet.headers, mapping.abono, BANK_ROLE_PATTERNS.abono, used);
    if (colAbono) used.push(colAbono);
    const colGlosa = resolveSheetColumn(sheet.headers, mapping.glosa, BANK_ROLE_PATTERNS.glosa, used);
    if (colGlosa) used.push(colGlosa);
    const colCartola = resolveSheetColumn(
      sheet.headers,
      mapping.numeroCartola,
      BANK_ROLE_PATTERNS.numeroCartola,
      used
    );
    const colTipo = resolveSheetColumn(
      sheet.headers,
      mapping.tipoMovimiento,
      BANK_ROLE_PATTERNS.tipoMovimiento,
      used
    );

    for (const row of sheet.rows) {
      totalRowsScanned++;
      const rowValues = Object.entries(row)
        .filter(([k]) => k !== '__rowNumber')
        .map(([, v]) => v);

      if (isSummaryOrNoiseRow(rowValues)) {
        discardedOtherRowsCount++;
        continue;
      }

      const rawFecha = colFecha ? row[colFecha] : undefined;
      const rawCargo = colCargo ? row[colCargo] : undefined;
      const rawAbono = colAbono ? row[colAbono] : undefined;
      const rawTipo = colTipo ? row[colTipo] : undefined;
      const rawGlosa = colGlosa ? row[colGlosa] : '';
      const rawCartola = colCartola ? row[colCartola] : '';

      const parsedDate = parseDateValue(rawFecha, sheetYear);
      const parsedCargo = parseClpAmount(rawCargo);
      const parsedAbono = parseClpAmount(rawAbono);

      // Explicitly check if this row is an Abono (deposit/credit) -> discard!
      if (rawTipo) {
        const normTipo = normalizeHeader(rawTipo);
        if (
          normTipo.includes('abono') ||
          normTipo.includes('credito') ||
          normTipo === 'c' ||
          normTipo === 'haber'
        ) {
          discardedAbonosCount++;
          discardedAbonosAmount += parsedCargo?.value ?? parsedAbono?.value ?? 0;
          continue;
        }
      }

      if (mapping.signedAmountMode) {
        if (!parsedCargo || parsedCargo.value === 0) {
          discardedOtherRowsCount++;
          continue;
        }
        if (!parsedCargo.isNegative) {
          discardedAbonosCount++;
          discardedAbonosAmount += parsedCargo.value;
          continue;
        }
      } else {
        if (!parsedCargo || parsedCargo.value === 0) {
          if (parsedAbono && parsedAbono.value > 0) {
            discardedAbonosCount++;
            discardedAbonosAmount += parsedAbono.value;
          } else {
            discardedOtherRowsCount++;
          }
          continue;
        }
      }

      // Fix B: Require a valid parsed date for bank charges to prevent phantom footer/summary rows!
      if (!parsedDate) {
        discardedNoDateRows.push({
          sourceFile: sheet.fileName,
          sourceSheet: sheet.sheetName,
          sourceRow: Number(row.__rowNumber ?? 0),
          rawFecha: String(rawFecha ?? '').trim() || '(vacía)',
          rawGlosa: String(rawGlosa ?? '').trim() || '(sin glosa)',
          monto: parsedCargo.value,
          reason: 'Fila con monto pero sin fecha válida (posible pie de página o subtotal)',
        });
        continue;
      }

      const mes = parsedDate.month;
      const fechaIso = parsedDate.iso;

      const cartolaStr =
        String(rawCartola ?? '').trim() ||
        sheet.detectedCartola ||
        `CART-${String(mes).padStart(2, '0')}`;

      const glosaStr = String(rawGlosa ?? '').trim() || '(Sin glosa bancaria)';

      monthsSet.add(mes);
      validCargosAmount += parsedCargo.value;

      cargos.push({
        id: `CAR-${String(seq++).padStart(4, '0')}`,
        numeroCartola: cartolaStr,
        mes,
        fecha: fechaIso,
        monto: parsedCargo.value,
        glosa: glosaStr,
        sourceFile: sheet.fileName,
        sourceSheet: sheet.sheetName,
        sourceRow: Number(row.__rowNumber ?? 0),
        rawRow: row,
        status: 'huerfano',
        matchType: null,
        matchId: null,
        matchedEgresoIds: [],
        confidence: 0,
        matchNotes: '',
      });
    }
  }

  return {
    cargos,
    stats: {
      filesCount: fileNames.size,
      sheetsCount: sheets.length,
      includedSheetsCount: includedSheets.length,
      monthsCovered: Array.from(monthsSet).sort((a, b) => a - b),
      detectedYear: inferredGlobalYear,
      totalRowsScanned,
      validCargosCount: cargos.length,
      validCargosAmount,
      discardedAbonosCount,
      discardedAbonosAmount,
      discardedNoDateCount: discardedNoDateRows.length,
      discardedNoDateRows,
      discardedOtherRowsCount,
    },
  };
}

/**
 * Consolidates ComunidadFeliz monthly Egresos preserving all original columns,
 * automatically excluding Anulado/Eliminado/Rechazado rows (Fix C),
 * and initializing numeroCartola = null.
 */
export function extractCfExpenses(
  sheets: RawSheetData[],
  mapping: CfColumnMapping,
  fallbackYear?: number,
  customFundOverrides?: Record<string, FundClassification>
): { egresos: CfExpense[]; stats: CfEtlStats } {
  const egresos: CfExpense[] = [];
  const fileNames = new Set<string>();
  const monthsSet = new Set<number>();
  const tipoStatsMap = new Map<string, UniqueTipoChip>();

  const includedSheets = sheets.filter((s) => s.included);
  const inferredGlobalYear =
    fallbackYear ??
    includedSheets.find((s) => s.detectedYear !== null)?.detectedYear ??
    new Date().getFullYear();

  let totalRowsScanned = 0;
  let validEgresosAmount = 0;
  let fondoReservaCount = 0;
  let fondoReservaAmount = 0;
  let otrosFondosCount = 0;
  let otrosFondosAmount = 0;
  let gastoOperacionalCount = 0;
  let gastoOperacionalAmount = 0;
  let discardedAnuladosCount = 0;
  let discardedAnuladosAmount = 0;
  let discardedReversasCount = 0;
  let discardedReversasAmount = 0;
  let discardedRowsCount = 0;

  let seq = 1;

  for (const sheet of includedSheets) {
    fileNames.add(sheet.fileName);
    const sheetYear = fallbackYear ?? sheet.detectedYear ?? inferredGlobalYear;

    // Resolve per-sheet columns with synonym fallback (Fix F)
    const used: string[] = [];
    const colFecha = resolveSheetColumn(
      sheet.headers,
      mapping.fechaGiro,
      CF_ROLE_PATTERNS.fechaGiro,
      used
    );
    if (colFecha) used.push(colFecha);
    const colMes = resolveSheetColumn(sheet.headers, mapping.mes, CF_ROLE_PATTERNS.mes, used);
    if (colMes) used.push(colMes);
    const colMonto = resolveSheetColumn(sheet.headers, mapping.monto, CF_ROLE_PATTERNS.monto, used);
    if (colMonto) used.push(colMonto);
    const colConcepto = resolveSheetColumn(
      sheet.headers,
      mapping.concepto,
      CF_ROLE_PATTERNS.concepto,
      used
    );
    if (colConcepto) used.push(colConcepto);
    const colTipo = resolveSheetColumn(sheet.headers, mapping.tipo, CF_ROLE_PATTERNS.tipo, used);
    if (colTipo) used.push(colTipo);
    const colCategoria = resolveSheetColumn(
      sheet.headers,
      mapping.categoria,
      CF_ROLE_PATTERNS.categoria,
      used
    );
    if (colCategoria) used.push(colCategoria);
    const colEstado = resolveSheetColumn(
      sheet.headers,
      mapping.estado,
      CF_ROLE_PATTERNS.estado,
      used
    );
    if (colEstado) used.push(colEstado);
    const colProveedor = resolveSheetColumn(
      sheet.headers,
      mapping.proveedor,
      CF_ROLE_PATTERNS.proveedor,
      used
    );
    if (colProveedor) used.push(colProveedor);
    const colFolio = resolveSheetColumn(sheet.headers, mapping.folio, CF_ROLE_PATTERNS.folio, used);

    for (const row of sheet.rows) {
      totalRowsScanned++;
      const rowValues = Object.entries(row)
        .filter(([k]) => k !== '__rowNumber')
        .map(([, v]) => v);

      if (isSummaryOrNoiseRow(rowValues)) {
        discardedRowsCount++;
        continue;
      }

      const rawFecha = colFecha ? row[colFecha] : undefined;
      const rawMes = colMes ? row[colMes] : undefined;
      const rawMonto = colMonto ? row[colMonto] : undefined;
      const rawConcepto = colConcepto ? row[colConcepto] : '';
      const rawTipo = colTipo ? row[colTipo] : '';
      const rawCategoria = colCategoria ? row[colCategoria] : '';
      const rawEstado = colEstado ? row[colEstado] : '';
      const rawProveedor = colProveedor ? row[colProveedor] : '';
      const rawFolio = colFolio ? row[colFolio] : '';

      const parsedMonto = parseClpAmount(rawMonto);
      if (!parsedMonto || parsedMonto.value === 0) {
        discardedRowsCount++;
        continue;
      }

      // Exclude negative accounting reversals / credit notes (e.g. -7.999.999 reversa provisión)
      if (parsedMonto.isNegative) {
        discardedReversasCount++;
        discardedReversasAmount += parsedMonto.value;
        continue;
      }

      // Fix C: Exclude annulled / voided / rejected ComunidadFeliz expenses!
      if (isAnuladoExpenseStatus(rawEstado)) {
        discardedAnuladosCount++;
        discardedAnuladosAmount += parsedMonto.value;
        continue;
      }

      const parsedDate = parseDateValue(rawFecha, sheetYear);
      const parsedMesFromCol = rawMes ? detectMonthFromLabel(String(rawMes)) : null;
      const mes = parsedDate?.month ?? parsedMesFromCol ?? sheet.detectedMonth ?? 1;
      const hasExactDate = Boolean(parsedDate);
      const fechaGiroIso =
        parsedDate?.iso ?? `${sheetYear}-${String(mes).padStart(2, '0')}-01`;

      const conceptoStr = String(rawConcepto ?? '').trim() || '(Sin concepto)';
      const proveedorStr = String(rawProveedor ?? '').trim();
      const folioStr = String(rawFolio ?? '').trim();
      const estadoOriginal = String(rawEstado ?? '').trim();

      const { tipo, tipoOriginal, esFondoReserva, esOtroFondo } = classifyExpenseType(
        rawTipo,
        conceptoStr,
        rawCategoria,
        customFundOverrides
      );

      monthsSet.add(mes);
      validEgresosAmount += parsedMonto.value;

      const existingTipo = tipoStatsMap.get(tipoOriginal);
      if (existingTipo) {
        existingTipo.count++;
        existingTipo.amount += parsedMonto.value;
        const b = existingTipo.breakdown[tipo] ?? { count: 0, amount: 0 };
        b.count++;
        b.amount += parsedMonto.value;
        existingTipo.breakdown[tipo] = b;

        const distinctKeys = Object.keys(existingTipo.breakdown) as FundClassification[];
        existingTipo.isMixed = distinctKeys.length > 1;
        // Prioritize Fondo de Reserva as primary badge color if any row under this label is Fondo de Reserva
        if (distinctKeys.includes('Fondo de Reserva')) {
          existingTipo.classification = 'Fondo de Reserva';
        }
      } else {
        tipoStatsMap.set(tipoOriginal, {
          label: tipoOriginal,
          count: 1,
          amount: parsedMonto.value,
          classification: tipo,
          isMixed: false,
          breakdown: {
            [tipo]: { count: 1, amount: parsedMonto.value },
          },
        });
      }

      if (esFondoReserva) {
        fondoReservaCount++;
        fondoReservaAmount += parsedMonto.value;
      } else if (esOtroFondo) {
        otrosFondosCount++;
        otrosFondosAmount += parsedMonto.value;
      } else {
        gastoOperacionalCount++;
        gastoOperacionalAmount += parsedMonto.value;
      }

      egresos.push({
        id: `EGR-${String(seq++).padStart(4, '0')}`,
        mes,
        fechaGiro: fechaGiroIso,
        hasExactDate,
        monto: parsedMonto.value,
        concepto: conceptoStr,
        proveedor: proveedorStr,
        tipo,
        tipoOriginal,
        esFondoReserva,
        esOtroFondo,
        estadoOriginal,
        folio: folioStr,
        sourceFile: sheet.fileName,
        sourceSheet: sheet.sheetName,
        sourceRow: Number(row.__rowNumber ?? 0),
        rawRow: row,
        rawHeaders: sheet.headers,
        numeroCartola: null,
        status: 'pendiente',
        matchType: null,
        matchId: null,
        matchedCargoIds: [],
        confidence: 0,
        matchNotes: '',
      });
    }
  }

  const uniqueTipoValues = Array.from(tipoStatsMap.values()).sort(
    (a, b) => b.amount - a.amount
  );

  return {
    egresos,
    stats: {
      filesCount: fileNames.size,
      sheetsCount: sheets.length,
      includedSheetsCount: includedSheets.length,
      monthsCovered: Array.from(monthsSet).sort((a, b) => a - b),
      detectedYear: inferredGlobalYear,
      totalRowsScanned,
      validEgresosCount: egresos.length,
      validEgresosAmount,
      fondoReservaCount,
      fondoReservaAmount,
      otrosFondosCount,
      otrosFondosAmount,
      gastoOperacionalCount,
      gastoOperacionalAmount,
      uniqueTipoValues,
      discardedAnuladosCount,
      discardedAnuladosAmount,
      discardedReversasCount,
      discardedReversasAmount,
      discardedRowsCount,
    },
  };
}
