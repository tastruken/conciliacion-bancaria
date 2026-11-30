import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  ListChecks,
  Play,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BankColumnMapping,
  BankEtlStats,
  CfColumnMapping,
  CfEtlStats,
  FundClassification,
  MONTH_SHORT,
  MatchingConfig,
  RawSheetData,
} from '../types/reconciliation';
import { getUnionHeaders } from '../utils/excelParser';
import { formatClp, getMonthName } from '../utils/normalizers';

interface UploadEtlPanelProps {
  bankSheets: RawSheetData[];
  cfSheets: RawSheetData[];
  bankMapping: BankColumnMapping;
  cfMapping: CfColumnMapping;
  bankStats: BankEtlStats | null;
  cfStats: CfEtlStats | null;
  inferredYear: number;
  auditYearOverride: number | null;
  config: MatchingConfig;
  isLoadingFiles: boolean;
  errorMsg: string | null;
  onUploadBank: (files: File[]) => void;
  onUploadCf: (files: File[]) => void;
  onToggleBankSheet: (sheetId: string) => void;
  onToggleCfSheet: (sheetId: string) => void;
  onClearBank: () => void;
  onClearCf: () => void;
  onCycleFundClassification: (label: string, current: FundClassification) => void;
  onChangeBankMapping: (next: BankColumnMapping) => void;
  onChangeCfMapping: (next: CfColumnMapping) => void;
  onChangeAuditYear: (year: number | null) => void;
  onChangeConfig: (next: MatchingConfig) => void;
  onLoadDemo: () => void;
  onDownloadDemo: (which: 'bank' | 'cf') => void;
  onRunReconciliation: () => void;
}

const AUDIT_YEAR_OPTIONS = [2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028];

export const UploadEtlPanel: React.FC<UploadEtlPanelProps> = ({
  bankSheets,
  cfSheets,
  bankMapping,
  cfMapping,
  bankStats,
  cfStats,
  inferredYear,
  auditYearOverride,
  config,
  isLoadingFiles,
  errorMsg,
  onUploadBank,
  onUploadCf,
  onToggleBankSheet,
  onToggleCfSheet,
  onClearBank,
  onClearCf,
  onCycleFundClassification,
  onChangeBankMapping,
  onChangeCfMapping,
  onChangeAuditYear,
  onChangeConfig,
  onLoadDemo,
  onDownloadDemo,
  onRunReconciliation,
}) => {
  const bankInputRef = useRef<HTMLInputElement>(null);
  const cfInputRef = useRef<HTMLInputElement>(null);
  const [showBankMapping, setShowBankMapping] = useState(false);
  const [showCfMapping, setShowCfMapping] = useState(false);
  const [showBankSheets, setShowBankSheets] = useState(false);
  const [showCfSheets, setShowCfSheets] = useState(false);
  const [showFundChips, setShowFundChips] = useState(false);
  const [showNoDateRows, setShowNoDateRows] = useState(false);
  const [showEngineConfig, setShowEngineConfig] = useState(false);
  const [dragTarget, setDragTarget] = useState<'bank' | 'cf' | null>(null);

  const bankHeaders = getUnionHeaders(bankSheets);
  const cfHeaders = getUnionHeaders(cfSheets);

  const canRun =
    (bankStats?.validCargosCount ?? 0) > 0 && (cfStats?.validEgresosCount ?? 0) > 0;

  const handleDrop = (e: React.DragEvent, target: 'bank' | 'cf') => {
    e.preventDefault();
    setDragTarget(null);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      /\.(xlsx|xls|csv)$/i.test(f.name)
    );
    if (files.length === 0) return;
    if (target === 'bank') onUploadBank(files);
    else onUploadCf(files);
  };

  return (
    <div className="space-y-6">
      {/* Intro & Quick Demo Banner — Navy Profundo Hero Card matching auditorcondominio.cl */}
      <div className="rounded-2xl border border-[#0A1128] bg-gradient-to-r from-[#0A1128] via-[#111b3a] to-[#1a274d] p-6 text-white shadow-md">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#C0C0C0]">
              <Layers className="h-4 w-4 text-[#ff2d92]" />
              Paso 1 · Ingesta y Consolidación (ETL 12 Meses)
            </div>
            <h2 className="mt-1.5 text-xl font-extrabold text-white">
              Carga tus Cartolas Bancarias y Egresos de{' '}
              <span className="text-[#ff2d92]">ComunidadFeliz</span>
            </h2>
            <p className="mt-2 border-l-2 border-[#B80068] pl-3 text-xs sm:text-sm text-slate-300 max-w-2xl">
              Sube un <strong className="text-white">Excel con 12 hojas</strong> o{' '}
              <strong className="text-white">múltiples archivos mensuales</strong>. El sistema descarta
              automáticamente Abonos, Saldos, filas sin fecha y egresos Anulados para auditar el 100 % de los cargos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 rounded-full bg-[#B80068] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#990056]"
            >
              <Sparkles className="h-4 w-4" />
              Cargar Demo 12 Meses
            </button>
            <button
              type="button"
              onClick={() => onDownloadDemo('bank')}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white px-3.5 py-2.5 text-xs font-bold text-[#0A1128] transition hover:bg-[#F4F6F9]"
            >
              <Download className="h-3.5 w-3.5" />
              Plantilla Cartolas
            </button>
            <button
              type="button"
              onClick={() => onDownloadDemo('cf')}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white px-3.5 py-2.5 text-xs font-bold text-[#0A1128] transition hover:bg-[#F4F6F9]"
            >
              <Download className="h-3.5 w-3.5" />
              Plantilla ComunidadFeliz
            </button>
          </div>
        </div>

        {/* Audit Year Selector (Fix A: handles DD/MM bank dates without year!) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3.5 text-xs">
          <div className="flex items-center gap-2 text-slate-200">
            <Calendar className="h-4 w-4 text-[#ff2d92] shrink-0" />
            <span>
              <strong className="text-white">Año de Auditoría</strong> (respaldo para cartolas con fecha{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-white">DD/MM</code> sin año):
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={auditYearOverride ?? 'auto'}
              onChange={(e) =>
                onChangeAuditYear(e.target.value === 'auto' ? null : Number(e.target.value))
              }
              className="rounded-lg border border-white/25 bg-white px-3 py-1.5 text-xs font-bold text-[#0A1128] focus:outline-none"
            >
              <option value="auto">Automático (Detectado: {inferredYear})</option>
              {AUDIT_YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>
                  Forzar año {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">Error al procesar archivo</p>
            <p className="mt-0.5 text-rose-700">{errorMsg}</p>
          </div>
        </div>
      )}

      {/* Dual Upload Columns */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* ENTRADA A: CARTOLAS BANCARIAS */}
        <div className="flex flex-col rounded-2xl border border-[#C0C0C0]/80 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#C0C0C0]/50 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 border border-brand-200 text-brand-600 font-bold text-sm">
                A
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Cartolas Bancarias</h3>
                <p className="text-xs text-slate-500">
                  Solo <span className="font-semibold text-brand-600">Cargos con fecha válida</span> (descarta Abonos, Saldos y totales)
                </p>
              </div>
            </div>
            {bankSheets.length > 0 && (
              <button
                type="button"
                onClick={onClearBank}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpiar
              </button>
            )}
          </div>

          <div className="p-5 flex-1 flex flex-col gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('bank');
              }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={(e) => handleDrop(e, 'bank')}
              onClick={() => bankInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
                dragTarget === 'bank'
                  ? 'border-brand-500 bg-brand-50'
                  : bankSheets.length > 0
                  ? 'border-brand-300 bg-brand-50/40 hover:border-brand-400'
                  : 'border-brand-200 bg-brand-50/20 hover:border-brand-400 hover:bg-brand-50/50'
              }`}
            >
              <input
                ref={bankInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) onUploadBank(files);
                  e.target.value = '';
                }}
              />
              <Upload className="mx-auto h-6 w-6 text-brand-600" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                {bankSheets.length > 0
                  ? 'Agregar más cartolas o reemplazar archivos'
                  : 'Arrastra tus Cartolas Bancarias (.xlsx, .xls, .csv)'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Soporta encabezados distintos entre hojas (resolución por sinónimos)
              </p>
            </div>

            {bankStats && bankSheets.length > 0 && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-brand-50/70 border border-brand-200 p-3">
                    <div className="text-xs font-medium text-brand-700">Cargos Válidos Extraídos</div>
                    <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                      {bankStats.validCargosCount}{' '}
                      <span className="text-xs font-normal text-slate-500">registros</span>
                    </div>
                    <div className="text-xs font-semibold text-brand-700 tabular-nums">
                      {formatClp(bankStats.validCargosAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4F6F9] border border-[#C0C0C0]/70 p-3">
                    <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
                      <Filter className="h-3.5 w-3.5 text-brand-600" />
                      Abonos Descartados
                    </div>
                    <div className="mt-1 text-lg font-bold text-slate-700 tabular-nums">
                      {bankStats.discardedAbonosCount}{' '}
                      <span className="text-xs font-normal text-slate-500">filas ignoradas</span>
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {formatClp(bankStats.discardedAbonosAmount)} excluidos
                    </div>
                  </div>
                </div>

                {/* Fix B: Reviewable drawer for rows dropped due to missing/invalid date */}
                {bankStats.discardedNoDateCount > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60">
                    <button
                      type="button"
                      onClick={() => setShowNoDateRows((v) => !v)}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-amber-900"
                    >
                      <span className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600" />
                        {bankStats.discardedNoDateCount} fila(s) con monto sin fecha válida descartadas (evita cargos fantasma)
                      </span>
                      {showNoDateRows ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showNoDateRows && (
                      <div className="border-t border-amber-200 p-3 space-y-1.5 max-h-40 overflow-y-auto text-[11px]">
                        {bankStats.discardedNoDateRows.map((d, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 border border-amber-100"
                          >
                            <div className="truncate">
                              <span className="font-semibold text-slate-800">{d.rawGlosa}</span>
                              <span className="text-slate-500">
                                {' '}
                                · {d.sourceSheet} fila {d.sourceRow} (fecha: {d.rawFecha})
                              </span>
                            </div>
                            <span className="font-bold text-amber-900 tabular-nums shrink-0">
                              {formatClp(d.monto)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 12-Month Coverage Pills */}
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>
                      Activas: <strong>{bankStats.includedSheetsCount}/{bankStats.sheetsCount}</strong> hoja(s) ·{' '}
                      <strong>{bankStats.monthsCovered.length}/12</strong> meses
                    </span>
                    <span className="text-brand-700 font-medium flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Solo Cargos
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                    {MONTH_SHORT.map((mName, idx) => {
                      const active = bankStats.monthsCovered.includes(idx + 1);
                      return (
                        <div
                          key={mName}
                          className={`rounded-md py-1 text-center text-[11px] font-semibold ${
                            active
                              ? 'bg-[#0A1128] text-white'
                              : 'bg-[#F4F6F9] border border-[#C0C0C0]/50 text-slate-500'
                          }`}
                        >
                          {mName}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Fix F: Sheet Selector Accordion */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowBankSheets((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <span className="flex items-center gap-2">
                      <ListChecks className="h-4 w-4 text-blue-600" />
                      Selector de Hojas ({bankStats.includedSheetsCount} de {bankSheets.length} activas)
                    </span>
                    {showBankSheets ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showBankSheets && (
                    <div className="border-t border-slate-200 p-3 max-h-44 overflow-y-auto space-y-1.5 text-xs">
                      {bankSheets.map((s) => (
                        <label
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#C0C0C0]/70 px-2.5 py-1.5 cursor-pointer hover:bg-brand-50/60"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={s.included}
                              onChange={() => onToggleBankSheet(s.id)}
                              className="rounded border-slate-300 text-blue-600"
                            />
                            <span className="font-semibold text-slate-800 truncate">
                              {s.sheetName}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              ({s.fileName})
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                            {s.detectedMonth ? getMonthName(s.detectedMonth) : 'Sin mes'} · {s.rows.length} filas
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                {/* Column Mapping Accordion */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowBankMapping((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                      Mapeo de Columnas Cartola (Auto-detectado)
                    </span>
                    {showBankMapping ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showBankMapping && (
                    <div className="border-t border-slate-200 p-3.5 grid grid-cols-2 gap-3 text-xs">
                      <ColumnSelect
                        label="Fecha *"
                        value={bankMapping.fecha}
                        options={bankHeaders}
                        onChange={(v) => onChangeBankMapping({ ...bankMapping, fecha: v })}
                      />
                      <ColumnSelect
                        label="Cargos (Pagos) *"
                        value={bankMapping.cargo}
                        options={bankHeaders}
                        onChange={(v) => onChangeBankMapping({ ...bankMapping, cargo: v })}
                      />
                      <ColumnSelect
                        label="Glosa / Descripción *"
                        value={bankMapping.glosa}
                        options={bankHeaders}
                        onChange={(v) => onChangeBankMapping({ ...bankMapping, glosa: v })}
                      />
                      <ColumnSelect
                        label="N° Cartola (opcional)"
                        value={bankMapping.numeroCartola}
                        options={bankHeaders}
                        allowEmpty
                        emptyLabel="(Auto por mes / encabezado)"
                        onChange={(v) =>
                          onChangeBankMapping({ ...bankMapping, numeroCartola: v })
                        }
                      />
                      <ColumnSelect
                        label="Abonos (a descartar)"
                        value={bankMapping.abono}
                        options={bankHeaders}
                        allowEmpty
                        onChange={(v) => onChangeBankMapping({ ...bankMapping, abono: v })}
                      />
                      <ColumnSelect
                        label="Tipo Mov. (opcional)"
                        value={bankMapping.tipoMovimiento}
                        options={bankHeaders}
                        allowEmpty
                        onChange={(v) =>
                          onChangeBankMapping({ ...bankMapping, tipoMovimiento: v })
                        }
                      />
                      <label className="col-span-2 flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2 text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bankMapping.signedAmountMode}
                          onChange={(e) =>
                            onChangeBankMapping({
                              ...bankMapping,
                              signedAmountMode: e.target.checked,
                            })
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>
                          Columna única con signo (montos <strong>negativos</strong> = Cargos, positivos = Abonos)
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* ENTRADA B: EGRESOS COMUNIDADFELIZ */}
        <div className="flex flex-col rounded-2xl border border-[#C0C0C0]/80 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#C0C0C0]/50 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 border border-brand-200 text-brand-600 font-bold text-sm">
                B
              </div>
              <div>
                <h3 className="font-bold text-slate-900">Movimientos de Egreso (ComunidadFeliz)</h3>
                <p className="text-xs text-slate-500">
                  Excluye <span className="font-semibold text-rose-700">Anulados</span> · agrega columna{' '}
                  <span className="font-semibold text-brand-600">N° Cartola</span>
                </p>
              </div>
            </div>
            {cfSheets.length > 0 && (
              <button
                type="button"
                onClick={onClearCf}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Limpiar
              </button>
            )}
          </div>

          <div className="p-5 flex-1 flex flex-col gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget('cf');
              }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={(e) => handleDrop(e, 'cf')}
              onClick={() => cfInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
                dragTarget === 'cf'
                  ? 'border-brand-500 bg-brand-50'
                  : cfSheets.length > 0
                  ? 'border-brand-300 bg-brand-50/40 hover:border-brand-400'
                  : 'border-brand-200 bg-brand-50/20 hover:border-brand-400 hover:bg-brand-50/50'
              }`}
            >
              <input
                ref={cfInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) onUploadCf(files);
                  e.target.value = '';
                }}
              />
              <Upload className="mx-auto h-6 w-6 text-brand-600" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                {cfSheets.length > 0
                  ? 'Agregar más egresos o reemplazar archivos'
                  : 'Arrastra los Egresos de ComunidadFeliz (.xlsx, .xls, .csv)'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Conserva todas las columnas originales para la exportación final
              </p>
            </div>

            {cfStats && cfSheets.length > 0 && (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-brand-50/70 border border-brand-200 p-2.5">
                    <div className="text-[11px] font-medium text-brand-700">Egresos Vigentes</div>
                    <div className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                      {cfStats.validEgresosCount}
                    </div>
                    <div className="text-[11px] font-semibold text-brand-700 tabular-nums truncate">
                      {formatClp(cfStats.validEgresosAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4F6F9] border border-[#C0C0C0]/70 p-2.5">
                    <div className="text-[11px] font-medium text-brand-700">Fondo Reserva</div>
                    <div className="mt-1 text-base font-bold text-[#0A1128] tabular-nums">
                      {cfStats.fondoReservaCount}
                    </div>
                    <div className="text-[11px] font-semibold text-brand-700 tabular-nums truncate">
                      {formatClp(cfStats.fondoReservaAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F4F6F9] border border-[#C0C0C0]/70 p-2.5">
                    <div className="text-[11px] font-medium text-slate-600">Otros Fondos</div>
                    <div className="mt-1 text-base font-bold text-[#0A1128] tabular-nums">
                      {cfStats.otrosFondosCount}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-700 tabular-nums truncate">
                      {formatClp(cfStats.otrosFondosAmount)}
                    </div>
                  </div>
                </div>

                {/* Fix 3: Interactive Fund Classification Chips (Con cargo a / Tipo) */}
                {cfStats.uniqueTipoValues.length > 0 && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/30">
                    <button
                      type="button"
                      onClick={() => setShowFundChips((v) => !v)}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-indigo-950"
                    >
                      <span className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-indigo-600" />
                        Clasificación de Fondos ({cfStats.uniqueTipoValues.length} valores en Con cargo a / Tipo)
                      </span>
                      {showFundChips ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    {showFundChips && (
                      <div className="border-t border-indigo-100 p-3 space-y-2 text-xs">
                        <p className="text-[11px] text-slate-600">
                          Haz clic en cualquier etiqueta para alternar entre{' '}
                          <span className="font-semibold text-indigo-700">Fondo de Reserva</span>,{' '}
                          <span className="font-semibold text-sky-700">Otros Fondos / Terceros</span> y{' '}
                          <span className="font-semibold text-slate-700">Gasto Operacional</span>:
                        </p>
                        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                          {cfStats.uniqueTipoValues.map((item) => {
                            const breakdownTooltip = item.isMixed
                              ? Object.entries(item.breakdown)
                                  .map(
                                    ([cls, b]) =>
                                      `${cls}: ${formatClp(b?.amount ?? 0)} (${b?.count ?? 0})`
                                  )
                                  .join(' · ')
                              : `${item.classification}: ${formatClp(item.amount)} (${item.count})`;

                            return (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() =>
                                  onCycleFundClassification(item.label, item.classification)
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                  item.isMixed
                                    ? 'border-amber-300 bg-gradient-to-r from-indigo-50 to-amber-50 text-indigo-950 hover:from-indigo-100 hover:to-amber-100'
                                    : item.classification === 'Fondo de Reserva'
                                    ? 'border-indigo-300 bg-indigo-100 text-indigo-900 hover:bg-indigo-200'
                                    : item.classification === 'Otros Fondos / Terceros'
                                    ? 'border-sky-300 bg-sky-100 text-sky-900 hover:bg-sky-200'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                                title={`${item.label} — ${breakdownTooltip} → Clic para unificar/cambiar`}
                              >
                                <span className="max-w-[180px] truncate">{item.label}</span>
                                {item.isMixed && (
                                  <span className="rounded bg-amber-200/90 px-1 py-0.2 text-[9px] font-bold uppercase text-amber-950">
                                    Mixto
                                  </span>
                                )}
                                <span className="opacity-70 tabular-nums">({item.count})</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Fix C: Anulados & Negative Reversals excluded banners */}
                {cfStats.discardedAnuladosCount > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    <span className="flex items-center gap-2 font-medium">
                      <Ban className="h-4 w-4 text-rose-500" />
                      <strong>{cfStats.discardedAnuladosCount}</strong> egreso(s) Anulado/Rechazado excluidos automáticamente
                    </span>
                    <span className="font-semibold text-slate-500 tabular-nums">
                      {formatClp(cfStats.discardedAnuladosAmount)}
                    </span>
                  </div>
                )}

                {cfStats.discardedReversasCount > 0 && (
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    <span className="flex items-center gap-2 font-medium">
                      <Filter className="h-4 w-4 text-slate-500" />
                      <strong>{cfStats.discardedReversasCount}</strong> ajuste(s) / reversa(s) negativa(s) excluidas
                    </span>
                    <span className="font-semibold text-slate-500 tabular-nums">
                      -{formatClp(cfStats.discardedReversasAmount)}
                    </span>
                  </div>
                )}

                {/* 12-Month Coverage Pills */}
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span>
                      Activas: <strong>{cfStats.includedSheetsCount}/{cfStats.sheetsCount}</strong> hoja(s) ·{' '}
                      <strong>{cfStats.monthsCovered.length}/12</strong> meses
                    </span>
                    <span className="text-brand-700 font-medium flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> N° Cartola = NULL inicial
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
                    {MONTH_SHORT.map((mName, idx) => {
                      const active = cfStats.monthsCovered.includes(idx + 1);
                      return (
                        <div
                          key={mName}
                          className={`rounded-md py-1 text-center text-[11px] font-semibold ${
                            active
                              ? 'bg-[#0A1128] text-white'
                              : 'bg-[#F4F6F9] border border-[#C0C0C0]/50 text-slate-500'
                          }`}
                        >
                          {mName}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Fix F: Sheet Selector Accordion */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowCfSheets((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <span className="flex items-center gap-2">
                      <ListChecks className="h-4 w-4 text-emerald-600" />
                      Selector de Hojas ({cfStats.includedSheetsCount} de {cfSheets.length} activas)
                    </span>
                    {showCfSheets ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showCfSheets && (
                    <div className="border-t border-slate-200 p-3 max-h-44 overflow-y-auto space-y-1.5 text-xs">
                      {cfSheets.map((s) => (
                        <label
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#C0C0C0]/70 px-2.5 py-1.5 cursor-pointer hover:bg-brand-50/60"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={s.included}
                              onChange={() => onToggleCfSheet(s.id)}
                              className="rounded border-slate-300 text-emerald-600"
                            />
                            <span className="font-semibold text-slate-800 truncate">
                              {s.sheetName}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate">
                              ({s.fileName})
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0 tabular-nums">
                            {s.detectedMonth ? getMonthName(s.detectedMonth) : 'Sin mes'} · {s.rows.length} filas
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                {/* Column Mapping Accordion */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowCfMapping((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                      Mapeo de Columnas ComunidadFeliz (Auto-detectado)
                    </span>
                    {showCfMapping ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {showCfMapping && (
                    <div className="border-t border-slate-200 p-3.5 grid grid-cols-2 gap-3 text-xs">
                      <ColumnSelect
                        label="Fecha Giro (opcional si existe Mes)"
                        value={cfMapping.fechaGiro}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, fechaGiro: v })}
                      />
                      <ColumnSelect
                        label="Mes (si no hay Fecha Giro)"
                        value={cfMapping.mes}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, mes: v })}
                      />
                      <ColumnSelect
                        label="Monto *"
                        value={cfMapping.monto}
                        options={cfHeaders}
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, monto: v })}
                      />
                      <ColumnSelect
                        label="Concepto / Descripción *"
                        value={cfMapping.concepto}
                        options={cfHeaders}
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, concepto: v })}
                      />
                      <ColumnSelect
                        label="Tipo / Con cargo a"
                        value={cfMapping.tipo}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, tipo: v })}
                      />
                      <ColumnSelect
                        label="Categoría (opcional)"
                        value={cfMapping.categoria}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, categoria: v })}
                      />
                      <ColumnSelect
                        label="Estado (excluir Anulados)"
                        value={cfMapping.estado}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, estado: v })}
                      />
                      <ColumnSelect
                        label="Proveedor / Beneficiario"
                        value={cfMapping.proveedor}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, proveedor: v })}
                      />
                      <ColumnSelect
                        label="Folio / N° Documento"
                        value={cfMapping.folio}
                        options={cfHeaders}
                        allowEmpty
                        onChange={(v) => onChangeCfMapping({ ...cfMapping, folio: v })}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Matching Engine Configuration + Primary Run CTA */}
      <div className="rounded-2xl border border-[#C0C0C0]/80 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <button
            type="button"
            onClick={() => setShowEngineConfig((v) => !v)}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#0A1128] hover:text-brand-500"
          >
            <Settings2 className="h-4 w-4 text-brand-600" />
            Parámetros del Motor (Nivel 1: 1:1 · Nivel 2: 1:N doble pasada · Inverso N:1 topes TEF)
            {showEngineConfig ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            disabled={!canRun || isLoadingFiles}
            onClick={onRunReconciliation}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#B80068] px-7 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#990056] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <Play className="h-4 w-4 fill-current" />
            {isLoadingFiles
              ? 'Procesando archivos...'
              : 'Ejecutar Conciliación Automática'}
          </button>
        </div>

        {showEngineConfig && (
          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 lg:grid-cols-3">
            {/* Level 1 Settings */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Nivel 1 · Pareo Exacto 1:1
              </div>
              <div className="text-xs">
                <label className="block font-medium text-slate-700 mb-1">
                  Alcance de búsqueda
                </label>
                <select
                  value={config.level1Scope}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      level1Scope: e.target.value as 'same_month' | 'date_window',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800"
                >
                  <option value="same_month">Mismo mes (Recomendado)</option>
                  <option value="date_window">Ventana de días (±{config.level1WindowDays}d)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.useFuzzyGlosa}
                  onChange={(e) =>
                    onChangeConfig({ ...config, useFuzzyGlosa: e.target.checked })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                Desempate por fuzzy matching entre Glosa y Concepto/Proveedor
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowCrossMonthFallback}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      allowCrossMonthFallback: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                Cruce de fin de mes / devengado mes siguiente
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.allowAnyMonthFallback}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      allowAnyMonthFallback: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                Pasada final anual (cheques cobrados meses después)
              </label>
            </div>

            {/* Level 2 (1:N) Settings with Fix G double pass */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                Nivel 2 · Agrupado 1:N (Subset Sum)
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableLevel2SubsetSum}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      enableLevel2SubsetSum: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                Pasada 2A: 1 cargo = N egresos misma fecha (0d)
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!config.enableLevel2SubsetSum}
                  checked={config.level2EnableFallbackWindow}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      level2EnableFallbackWindow: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                Pasada 2B automática con desfase (±{config.level2FallbackDays} días hábiles)
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Desfase 2ª pasada</label>
                  <select
                    disabled={!config.enableLevel2SubsetSum || !config.level2EnableFallbackWindow}
                    value={config.level2FallbackDays}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        level2FallbackDays: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 disabled:bg-slate-100"
                  >
                    <option value={1}>±1 día</option>
                    <option value={2}>±2 días (Rec.)</option>
                    <option value={3}>±3 días</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Máx. egresos</label>
                  <input
                    type="number"
                    min={2}
                    max={15}
                    disabled={!config.enableLevel2SubsetSum}
                    value={config.level2MaxSubsetSize}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        level2MaxSubsetSize: Math.min(15, Math.max(2, Number(e.target.value))),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* Level 2 Reverse (N:1) Settings (Fix D) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-violet-700">
                Nivel 2 Inverso · N:1 (Topes TEF)
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableLevel2ReverseNto1}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      enableLevel2ReverseNto1: e.target.checked,
                    })
                  }
                  className="rounded border-slate-300 text-violet-600"
                />
                Detectar N cargos bancarios → 1 egreso CF (pagos fraccionados)
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Ventana TEF (± días)
                  </label>
                  <select
                    disabled={!config.enableLevel2ReverseNto1}
                    value={config.level2ReverseWindowDays}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        level2ReverseWindowDays: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 disabled:bg-slate-100"
                  >
                    <option value={2}>±2 días</option>
                    <option value={3}>±3 días</option>
                    <option value={5}>±5 días (Rec.)</option>
                    <option value={7}>±7 días</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Tolerancia redondeo
                  </label>
                  <select
                    value={config.roundingToleranceClp}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        roundingToleranceClp: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  >
                    <option value={0}>$0 (Exacto estricto)</option>
                    <option value={5}>±$5 CLP (Rec.)</option>
                    <option value={10}>±$10 CLP</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Ej: Factura de $12M en ComunidadFeliz pagada en 2 transferencias de $7M + $5M por tope diario bancario.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface ColumnSelectProps {
  label: string;
  value: string;
  options: string[];
  allowEmpty?: boolean;
  emptyLabel?: string;
  onChange: (val: string) => void;
}

const ColumnSelect: React.FC<ColumnSelectProps> = ({
  label,
  value,
  options,
  allowEmpty = false,
  emptyLabel = '(No asignada)',
  onChange,
}) => (
  <div>
    <label className="block font-medium text-slate-600 mb-1">{label}</label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg border border-[#C0C0C0] bg-white px-2.5 py-1.5 text-slate-800 focus:border-[#0A1128] focus:outline-none"
    >
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {!allowEmpty && !value && <option value="">-- Seleccionar --</option>}
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  </div>
);
