export const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export const MONTH_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

export interface RawSheetData {
  id: string;
  fileName: string;
  sheetName: string;
  sheetIndex: number;
  included: boolean; // Allows toggling sheets on/off before ETL
  detectedMonth: number | null; // 1..12
  detectedYear: number | null; // e.g. 2025, 2026
  detectedCartola: string | null;
  headerRowIndex: number;
  headers: string[];
  rows: Record<string, unknown>[];
  rawPreviewRows: unknown[][];
}

export interface BankColumnMapping {
  fecha: string;
  cargo: string; // Columna de Cargos (o monto único si viene con signo/tipo)
  abono: string; // Opcional: para verificar y descartar abonos explícitamente
  saldo: string; // Opcional: ignorado explícitamente
  glosa: string;
  numeroCartola: string; // Opcional: si no existe columna, se toma de metadatos o mes
  tipoMovimiento: string; // Opcional: ej. "Cargo" / "Abono" o "D" / "C"
  signedAmountMode: boolean; // true cuando la columna `cargo` trae negativos = cargos y positivos = abonos
}

export interface CfColumnMapping {
  fechaGiro: string;
  mes: string; // Opcional: cuando ComunidadFeliz exporta columna "Mes" en vez de Fecha Giro
  monto: string;
  concepto: string;
  tipo: string; // Gasto Operacional vs Fondo de Reserva (ej. "Con cargo a" / "Tipo")
  categoria: string; // Opcional: ej. "Categoría" (apoya detección de Fondo de Reserva)
  estado: string; // Opcional: Pagado / Anulado / Rechazado
  proveedor: string; // Opcional
  folio: string; // Opcional (N° egreso / documento / cheque)
}

export interface DiscardedRowPreview {
  sourceFile: string;
  sourceSheet: string;
  sourceRow: number;
  rawFecha: string;
  rawGlosa: string;
  monto: number;
  reason: string;
}

export interface BankEtlStats {
  filesCount: number;
  sheetsCount: number;
  includedSheetsCount: number;
  monthsCovered: number[];
  detectedYear: number | null;
  totalRowsScanned: number;
  validCargosCount: number;
  validCargosAmount: number;
  discardedAbonosCount: number;
  discardedAbonosAmount: number;
  discardedNoDateCount: number;
  discardedNoDateRows: DiscardedRowPreview[];
  discardedOtherRowsCount: number; // Saldos, totales, vacíos
}

export type FundClassification =
  | 'Fondo de Reserva'
  | 'Otros Fondos / Terceros'
  | 'Gasto Operacional';

export interface UniqueTipoChip {
  label: string;
  count: number;
  amount: number;
  classification: FundClassification;
  isMixed: boolean;
  breakdown: Partial<Record<FundClassification, { count: number; amount: number }>>;
}

export interface CfEtlStats {
  filesCount: number;
  sheetsCount: number;
  includedSheetsCount: number;
  monthsCovered: number[];
  detectedYear: number | null;
  totalRowsScanned: number;
  validEgresosCount: number;
  validEgresosAmount: number;
  fondoReservaCount: number;
  fondoReservaAmount: number;
  otrosFondosCount: number;
  otrosFondosAmount: number;
  gastoOperacionalCount: number;
  gastoOperacionalAmount: number;
  uniqueTipoValues: UniqueTipoChip[];
  discardedAnuladosCount: number;
  discardedAnuladosAmount: number;
  discardedReversasCount: number;
  discardedReversasAmount: number;
  discardedRowsCount: number;
}

export type MatchType = '1:1' | '1:N' | 'N:1' | 'manual';

export interface BankCharge {
  id: string; // CAR-0001
  numeroCartola: string;
  mes: number; // 1..12
  fecha: string; // YYYY-MM-DD
  monto: number; // CLP positive integer
  glosa: string;
  sourceFile: string;
  sourceSheet: string;
  sourceRow: number;
  rawRow: Record<string, unknown>;
  // Reconciliation state
  status: 'conciliado' | 'huerfano';
  matchType: MatchType | null;
  matchId: string | null;
  matchedEgresoIds: string[];
  confidence: number; // 0..100
  matchNotes: string;
}

export interface CfExpense {
  id: string; // EGR-0001
  mes: number; // 1..12
  fechaGiro: string; // YYYY-MM-DD
  hasExactDate: boolean; // false when CF export only provides "Mes" without exact day
  monto: number; // CLP positive integer
  concepto: string;
  proveedor: string;
  tipo: FundClassification;
  tipoOriginal: string;
  esFondoReserva: boolean;
  esOtroFondo: boolean;
  estadoOriginal: string;
  folio: string;
  sourceFile: string;
  sourceSheet: string;
  sourceRow: number;
  rawRow: Record<string, unknown>;
  rawHeaders: string[];
  // Core reconciliation column added to ComunidadFeliz table
  numeroCartola: string | null; // Single cartola or comma-separated if N:1 spans multiple cartolas
  status: 'conciliado' | 'pendiente';
  matchType: MatchType | null;
  matchId: string | null;
  matchedCargoIds: string[]; // Supports 1:1, 1:N, N:1 and N:M!
  confidence: number; // 0..100
  matchNotes: string;
}

export interface MatchGroup {
  id: string; // M-0001
  type: MatchType;
  cargoIds: string[]; // 1 cargo for 1:1 / 1:N, N cargos for N:1 / manual N:M
  egresoIds: string[]; // 1 egreso for 1:1 / N:1, N egresos for 1:N / manual N:M
  numeroCartola: string; // Unique cartola(s) joined by ", "
  mes: number;
  fechaCargo: string;
  cargoMonto: number; // Total sum of cargos in group
  egresosSuma: number; // Total sum of egresos in group
  diferencia: number; // cargoMonto - egresosSuma
  confidence: number;
  reason: string;
}

export interface MatchingConfig {
  level1Scope: 'same_month' | 'date_window';
  level1WindowDays: number;
  allowCrossMonthFallback: boolean;
  crossMonthWindowDays: number;
  allowAnyMonthFallback: boolean; // Pasada final para cheques/egresos cobrados meses después
  useFuzzyGlosa: boolean;
  enableLevel2SubsetSum: boolean;
  level2DateToleranceDays: number; // Pasada 2A: 0 = mismo día exacto (por defecto)
  level2EnableFallbackWindow: boolean; // Pasada 2B: segunda pasada automática con desfase
  level2FallbackDays: number; // Por defecto ±2 días hábiles
  level2MaxSubsetSize: number; // ej. hasta 12 egresos por nómina
  enableLevel2ReverseNto1: boolean; // Nivel 2 Inverso: N cargos bancarios -> 1 egreso CF (topes TEF)
  level2ReverseWindowDays: number; // Por defecto ±5 días para transferencias divididas
  roundingToleranceClp: number; // Tolerancia de redondeo en pesos (ej. $0 a $10) para pasadas finales
}

export const DEFAULT_MATCHING_CONFIG: MatchingConfig = {
  level1Scope: 'same_month',
  level1WindowDays: 7,
  allowCrossMonthFallback: true,
  crossMonthWindowDays: 4,
  allowAnyMonthFallback: true,
  useFuzzyGlosa: true,
  enableLevel2SubsetSum: true,
  level2DateToleranceDays: 0,
  level2EnableFallbackWindow: true,
  level2FallbackDays: 2,
  level2MaxSubsetSize: 12,
  enableLevel2ReverseNto1: true,
  level2ReverseWindowDays: 5,
  roundingToleranceClp: 5,
};

export interface MonthlyAuditRow {
  mes: number;
  mesNombre: string;
  totalCargosCount: number;
  totalCargosAmount: number;
  cargosConciliadosCount: number;
  cargosConciliadosAmount: number;
  cargos1to1Count: number;
  cargos1toNCount: number;
  cargosNto1Count: number;
  cargosManualCount: number;
  cargosHuerfanosCount: number;
  cargosHuerfanosAmount: number;
  cuadraturaCountPct: number;
  cuadraturaAmountPct: number;
  totalEgresosCount: number;
  totalEgresosAmount: number;
  egresosConciliadosCount: number;
  egresosConciliadosAmount: number;
  egresosPendientesCount: number;
  egresosPendientesAmount: number;
  fondoReservaConciliadoCount: number;
  fondoReservaConciliadoAmount: number;
  otrosFondosConciliadoCount: number;
  otrosFondosConciliadoAmount: number;
  gastoOperacionalConciliadoAmount: number;
}

export interface AuditSummary {
  totalCargosCount: number;
  totalCargosAmount: number;
  cargosConciliadosCount: number;
  cargosConciliadosAmount: number;
  cargosHuerfanosCount: number;
  cargosHuerfanosAmount: number;
  earlyJanOrphansCount: number; // Cargos huérfanos 1-10 de enero (posible arrastre Dic año anterior)
  earlyJanOrphansAmount: number;
  cargos1to1Count: number;
  cargos1to1Amount: number;
  cargos1toNCount: number;
  cargos1toNAmount: number;
  cargosNto1Count: number;
  cargosNto1Amount: number;
  cargosManualCount: number;
  cargosManualAmount: number;
  cuadraturaCountPct: number;
  cuadraturaAmountPct: number;
  totalEgresosCount: number;
  totalEgresosAmount: number;
  egresosConciliadosCount: number;
  egresosConciliadosAmount: number;
  egresosPendientesCount: number;
  egresosPendientesAmount: number;
  fondoReservaConciliadoCount: number;
  fondoReservaConciliadoAmount: number;
  fondoReservaPendienteCount: number;
  fondoReservaPendienteAmount: number;
  otrosFondosConciliadoCount: number;
  otrosFondosConciliadoAmount: number;
  otrosFondosPendienteCount: number;
  otrosFondosPendienteAmount: number;
  gastoOperacionalConciliadoCount: number;
  gastoOperacionalConciliadoAmount: number;
  monthly: MonthlyAuditRow[];
}

export interface ReconciliationResult {
  cargos: BankCharge[];
  egresos: CfExpense[];
  matches: MatchGroup[];
  summary: AuditSummary;
  executionMs: number;
}
