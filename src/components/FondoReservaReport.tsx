import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  Landmark,
  Layers,
  Wallet,
} from 'lucide-react';
import { MONTH_SHORT, ReconciliationResult } from '../types/reconciliation';
import { formatClp, formatDateCl, getMonthName } from '../utils/normalizers';

interface FondoReservaReportProps {
  result: ReconciliationResult;
  onExportFondoReserva: () => void;
}

export const FondoReservaReport: React.FC<FondoReservaReportProps> = ({
  result,
  onExportFondoReserva,
}) => {
  const { summary, cargos, egresos } = result;
  const [showOtrosFondos, setShowOtrosFondos] = useState(false);

  const cargoMap = useMemo(() => new Map(cargos.map((c) => [c.id, c])), [cargos]);

  const frConciliados = useMemo(
    () =>
      egresos
        .filter((e) => e.esFondoReserva && e.status === 'conciliado' && e.numeroCartola !== null)
        .sort((a, b) => a.fechaGiro.localeCompare(b.fechaGiro)),
    [egresos]
  );

  const otrosFondosConciliados = useMemo(
    () =>
      egresos
        .filter((e) => e.esOtroFondo && e.status === 'conciliado' && e.numeroCartola !== null)
        .sort((a, b) => a.fechaGiro.localeCompare(b.fechaGiro)),
    [egresos]
  );

  const frPendientes = useMemo(
    () =>
      egresos
        .filter((e) => e.esFondoReserva && (e.status !== 'conciliado' || e.numeroCartola === null))
        .sort((a, b) => a.fechaGiro.localeCompare(b.fechaGiro)),
    [egresos]
  );

  const totalConciliado =
    summary.gastoOperacionalConciliadoAmount +
    summary.fondoReservaConciliadoAmount +
    summary.otrosFondosConciliadoAmount;

  const frPct =
    totalConciliado > 0 ? (summary.fondoReservaConciliadoAmount / totalConciliado) * 100 : 0;
  const otrosPct =
    totalConciliado > 0 ? (summary.otrosFondosConciliadoAmount / totalConciliado) * 100 : 0;
  const opPct = Math.max(0, 100 - frPct - otrosPct);

  const maxMonthFr = Math.max(
    1,
    ...summary.monthly.map((m) => m.fondoReservaConciliadoAmount)
  );

  // Breakdown of Otros Fondos by original "Con cargo a" label
  const otrosFondosGrouped = useMemo(() => {
    const map = new Map<string, { label: string; count: number; amount: number }>();
    for (const e of otrosFondosConciliados) {
      const cur = map.get(e.tipoOriginal) ?? { label: e.tipoOriginal, count: 0, amount: 0 };
      cur.count++;
      cur.amount += e.monto;
      map.set(e.tipoOriginal, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [otrosFondosConciliados]);

  return (
    <div className="space-y-6">
      {/* Header & 3-Way Accounting Distinction */}
      <div className="rounded-2xl border border-[#C0C0C0]/70 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-700">
              <Landmark className="h-4 w-4" />
              Reporte Patrimonial Independiente · Fondo de Reserva y Otros Fondos
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-[#0A1128]">
              Cargos Bancarios Ejecutados contra Patrimonio y Fondos Específicos
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Separa con claridad los desembolsos conciliados en banco según su origen contable:{' '}
              <strong className="text-brand-700">Fondo de Reserva</strong> (patrimonio),{' '}
              <strong className="text-sky-800">Otros Fondos / Terceros</strong> (DAP, garantías de mudanza,
              siniestros, seguros individuales, fondo fijo) y{' '}
              <strong>Gasto Operacional</strong> (prorrateable por alícuota en la cuota mensual).
            </p>
          </div>

          <button
            type="button"
            onClick={onExportFondoReserva}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#B80068] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#990056] shrink-0"
          >
            <Download className="h-4 w-4" />
            Exportar Fondo de Reserva (.xlsx)
          </button>
        </div>

        {/* 3-Way Split Cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-brand-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-brand-700">
              <span>Fondo de Reserva (Patrimonio)</span>
              <Wallet className="h-4 w-4" />
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-950 tabular-nums">
              {formatClp(summary.fondoReservaConciliadoAmount)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {summary.fondoReservaConciliadoCount} partidas respaldadas en cartola ({frPct.toFixed(1)}%)
            </div>
          </div>

          <div className="rounded-xl border border-sky-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-sky-700">
              <span>Otros Fondos / Terceros</span>
              <Layers className="h-4 w-4" />
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-sky-950 tabular-nums">
              {formatClp(summary.otrosFondosConciliadoAmount)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {summary.otrosFondosConciliadoCount} partidas conciliadas (DAP, garantías, siniestros · {otrosPct.toFixed(1)}%)
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="text-xs font-semibold text-slate-600">
              Gasto Operacional Conciliado (Prorrateo GC)
            </div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatClp(summary.gastoOperacionalConciliadoAmount)}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {summary.gastoOperacionalConciliadoCount} partidas operacionales ({opPct.toFixed(1)}%)
            </div>
          </div>
        </div>

        {/* 3-Color Distribution Bar */}
        <div className="mt-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-brand-50 flex">
            <div
              className="bg-slate-700 transition-all"
              style={{ width: `${opPct}%` }}
              title={`Gasto Operacional: ${opPct.toFixed(1)}%`}
            />
            <div
              className="bg-brand-600 transition-all"
              style={{ width: `${frPct}%` }}
              title={`Fondo de Reserva: ${frPct.toFixed(1)}%`}
            />
            <div
              className="bg-brand-300 transition-all"
              style={{ width: `${otrosPct}%` }}
              title={`Otros Fondos / Terceros: ${otrosPct.toFixed(1)}%`}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-700" />
              Operacional ({opPct.toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1.5 font-semibold text-brand-700">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
              Fondo de Reserva ({frPct.toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1.5 font-semibold text-brand-500">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-300" />
              Otros Fondos / Terceros ({otrosPct.toFixed(1)}%)
            </span>
          </div>
        </div>
      </div>

      {/* Monthly Distribution Chart of Fondo de Reserva */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 mb-4">
          Desembolsos Mensuales contra Fondo de Reserva (Conciliados en Banco)
        </h3>
        <div className="grid grid-cols-12 gap-2 items-end h-32">
          {summary.monthly.map((m, idx) => {
            const hPct =
              m.fondoReservaConciliadoAmount > 0
                ? Math.max(12, (m.fondoReservaConciliadoAmount / maxMonthFr) * 100)
                : 0;
            return (
              <div key={m.mes} className="flex flex-col items-center h-full justify-end">
                <div className="text-[10px] font-semibold text-brand-700 mb-1 tabular-nums">
                  {m.fondoReservaConciliadoAmount > 0
                    ? `$${(m.fondoReservaConciliadoAmount / 1_000_000).toFixed(1)}M`
                    : ''}
                </div>
                <div
                  className={`w-full max-w-[34px] rounded-t-md transition ${
                    m.fondoReservaConciliadoAmount > 0 ? 'bg-brand-600' : 'bg-slate-200/80'
                  }`}
                  style={{
                    height: `${hPct}%`,
                    minHeight: m.fondoReservaConciliadoAmount > 0 ? '10px' : '4px',
                  }}
                  title={`${m.mesNombre}: ${formatClp(m.fondoReservaConciliadoAmount)}`}
                />
                <div className="mt-1.5 text-[11px] font-medium text-slate-600">
                  {MONTH_SHORT[idx]}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Itemized Table: Reconciled Fondo de Reserva */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-brand-100 px-5 py-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <CheckCircle2 className="h-4 w-4 text-brand-600" />
            Detalle de Partidas Conciliadas — Fondo de Reserva ({frConciliados.length})
          </div>
          <span className="text-sm font-extrabold text-brand-700 tabular-nums">
            Total: {formatClp(summary.fondoReservaConciliadoAmount)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-brand-50/70 text-brand-950 border-b border-brand-100">
              <tr>
                <th className="px-4 py-3 font-semibold">Mes</th>
                <th className="px-3 py-3 font-semibold">N° Cartola</th>
                <th className="px-3 py-3 font-semibold">Fecha Banco</th>
                <th className="px-3 py-3 font-semibold">Proveedor</th>
                <th className="px-3 py-3 font-semibold">Concepto (ComunidadFeliz)</th>
                <th className="px-3 py-3 font-semibold">Con cargo a</th>
                <th className="px-3 py-3 font-semibold">Match</th>
                <th className="px-4 py-3 font-semibold text-right">Monto Patrimonio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {frConciliados.map((e) => {
                const linkedCargos = e.matchedCargoIds
                  .map((id) => cargoMap.get(id))
                  .filter((c): c is NonNullable<typeof c> => Boolean(c));
                const firstCargo = linkedCargos[0];

                return (
                  <tr key={e.id} className="hover:bg-indigo-50/20">
                    <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                      {getMonthName(e.mes)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="rounded-md bg-indigo-100 px-2 py-0.5 font-mono font-bold text-indigo-800">
                        {e.numeroCartola}
                      </span>
                    </td>
                    <td className="px-3 py-3 tabular-nums whitespace-nowrap text-slate-700">
                      {firstCargo
                        ? formatDateCl(firstCargo.fecha)
                        : e.hasExactDate
                        ? formatDateCl(e.fechaGiro)
                        : getMonthName(e.mes)}
                    </td>
                    <td className="px-3 py-3 text-slate-700 font-medium">
                      {e.proveedor || '—'}
                    </td>
                    <td className="px-3 py-3 font-semibold text-slate-900 max-w-[260px]">
                      {e.concepto}
                    </td>
                    <td className="px-3 py-3 text-indigo-700 text-[11px] max-w-[180px] truncate">
                      {e.tipoOriginal}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                        {e.matchType}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-extrabold text-indigo-900 tabular-nums whitespace-nowrap">
                      {formatClp(e.monto)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {frConciliados.length > 0 && (
              <tfoot className="bg-[#0A1128] text-white font-bold">
                <tr>
                  <td colSpan={7} className="px-4 py-3">
                    TOTAL CARGOS BANCARIOS EJECUTADOS CONTRA FONDO DE RESERVA (PATRIMONIO)
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatClp(summary.fondoReservaConciliadoAmount)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {frConciliados.length === 0 && (
          <div className="p-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Info className="h-6 w-6 text-slate-400" />
            No se detectaron egresos conciliados clasificados como "Fondo de Reserva".
          </div>
        )}
      </div>

      {/* Otros Fondos / Terceros Summary & Expandable Detail (Fix 3) */}
      {otrosFondosConciliados.length > 0 && (
        <div className="rounded-2xl border border-sky-200 bg-white shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setShowOtrosFondos((v) => !v)}
            className="flex w-full items-center justify-between bg-sky-50/60 px-5 py-4 text-left"
          >
            <div>
              <div className="flex items-center gap-2 font-bold text-sky-950">
                <Layers className="h-4 w-4 text-sky-600" />
                Otros Fondos / Terceros Conciliados ({otrosFondosConciliados.length} partidas ·{' '}
                <span className="tabular-nums">{formatClp(summary.otrosFondosConciliadoAmount)}</span>)
              </div>
              <p className="mt-0.5 text-xs text-sky-800/80">
                Fondos separados del Gasto Operacional (puedes reclasificar cualquiera como Fondo de Reserva en la pestaña 1 · Carga y ETL)
              </p>
            </div>
            {showOtrosFondos ? (
              <ChevronUp className="h-5 w-5 text-sky-700" />
            ) : (
              <ChevronDown className="h-5 w-5 text-sky-700" />
            )}
          </button>

          {/* Compact Breakdown Pills */}
          <div className="border-t border-sky-100 px-5 py-3 flex flex-wrap gap-2">
            {otrosFondosGrouped.map((g) => (
              <div
                key={g.label}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/40 px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-sky-950">{g.label}</span>
                <span className="text-sky-700 font-bold tabular-nums">{formatClp(g.amount)}</span>
                <span className="text-slate-500">({g.count})</span>
              </div>
            ))}
          </div>

          {showOtrosFondos && (
            <div className="border-t border-sky-100 overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Mes</th>
                    <th className="px-3 py-2.5 font-semibold">N° Cartola</th>
                    <th className="px-3 py-2.5 font-semibold">Fondo (Con cargo a)</th>
                    <th className="px-3 py-2.5 font-semibold">Proveedor</th>
                    <th className="px-3 py-2.5 font-semibold">Concepto</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {otrosFondosConciliados.map((e) => (
                    <tr key={e.id} className="hover:bg-sky-50/20">
                      <td className="px-4 py-2 whitespace-nowrap text-slate-700">
                        {getMonthName(e.mes)}
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-sky-800 whitespace-nowrap">
                        {e.numeroCartola}
                      </td>
                      <td className="px-3 py-2 font-semibold text-sky-900">{e.tipoOriginal}</td>
                      <td className="px-3 py-2 text-slate-700">{e.proveedor || '—'}</td>
                      <td className="px-3 py-2 text-slate-900 max-w-[260px] truncate" title={e.concepto}>
                        {e.concepto}
                      </td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-slate-900">
                        {formatClp(e.monto)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Pending (Unreconciled) Fondo de Reserva Warning */}
      {frPendientes.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 text-amber-600 shrink-0" />
            <div className="flex-1">
              <h4 className="text-sm font-bold text-amber-950">
                {frPendientes.length} Egreso{frPendientes.length > 1 ? 's' : ''} de Fondo de Reserva
                sin cobro bancario aún ({formatClp(summary.fondoReservaPendienteAmount)})
              </h4>
              <p className="mt-0.5 text-xs text-amber-800">
                Figuran emitidos en ComunidadFeliz contra Fondo de Reserva pero aún no tienen N° de
                Cartola (no aparecen cargados en banco). No se incluyen en el total ejecutado superior.
              </p>
              <div className="mt-3 space-y-1.5">
                {frPendientes.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between rounded-xl bg-white border border-amber-200/80 px-3.5 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900">{e.concepto}</span>
                      <span className="text-slate-500">
                        {' '}
                        · {e.hasExactDate ? formatDateCl(e.fechaGiro) : getMonthName(e.mes)} ·{' '}
                        {e.proveedor}
                      </span>
                    </div>
                    <span className="font-bold text-amber-900 tabular-nums">
                      {formatClp(e.monto)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
