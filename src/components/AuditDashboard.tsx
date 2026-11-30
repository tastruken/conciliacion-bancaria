import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Layers,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { MONTH_SHORT, ReconciliationResult } from '../types/reconciliation';
import { formatClp } from '../utils/normalizers';

interface AuditDashboardProps {
  result: ReconciliationResult;
  onNavigateTab: (tab: 'consolidado' | 'excepciones' | 'fondo_reserva', filterMonth?: number) => void;
}

export const AuditDashboard: React.FC<AuditDashboardProps> = ({
  result,
  onNavigateTab,
}) => {
  const { summary, executionMs } = result;
  const maxMonthAmount = Math.max(
    1,
    ...summary.monthly.map((m) => m.totalCargosAmount)
  );

  return (
    <div className="space-y-6">
      {/* HERO AUDIT GAUGE: Navy Profundo (#0A1128) Contrast Hero Card matching auditorcondominio.cl */}
      <div className="rounded-2xl border border-[#0A1128] bg-gradient-to-r from-[#0A1128] via-[#111b3a] to-[#1a274d] p-6 text-white shadow-md">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#C0C0C0]">
              <ShieldCheck className="h-4 w-4 text-[#ff2d92]" />
              Métrica Principal de Auditoría · Objetivo 100% Cargos Bancarios
            </div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-4xl font-extrabold tracking-tight text-white tabular-nums">
                {summary.cuadraturaCountPct.toFixed(1)}%
              </span>
              <span className="text-sm font-medium text-slate-300">
                en cantidad ({summary.cargosConciliadosCount} de {summary.totalCargosCount} cargos pareados)
              </span>
              <span className="text-slate-500">·</span>
              <span className="text-lg font-bold text-emerald-300 tabular-nums">
                {summary.cuadraturaAmountPct.toFixed(2)}%
              </span>
              <span className="text-sm text-slate-300">
                en monto ({formatClp(summary.cargosConciliadosAmount)} de{' '}
                {formatClp(summary.totalCargosAmount)})
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Motor ejecutado en {executionMs} ms · Nivel 1 (1:1 exacto + fuzzy glosa) + Nivel 2 (1:N doble pasada 0d/±2d + N:1 topes TEF).
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            {summary.cargosHuerfanosCount > 0 ? (
              <button
                type="button"
                onClick={() => onNavigateTab('excepciones')}
                className="inline-flex items-center gap-2 rounded-full bg-[#B80068] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#990056]"
              >
                <AlertTriangle className="h-4 w-4" />
                Auditar {summary.cargosHuerfanosCount} Cargo
                {summary.cargosHuerfanosCount > 1 ? 's' : ''} Huérfano
                {summary.cargosHuerfanosCount > 1 ? 's' : ''}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white">
                <CheckCircle2 className="h-4 w-4" />
                100% de Cargos Auditados
              </div>
            )}
          </div>
        </div>

        {/* Visual Progress Bar on Navy Hero — Harmonious Semantic Scale */}
        <div className="mt-5">
          <div className="h-3 w-full overflow-hidden rounded-full bg-white/10 flex gap-px">
            <div
              className="bg-emerald-400 transition-all duration-500"
              style={{
                width: `${
                  summary.totalCargosAmount > 0
                    ? (summary.cargos1to1Amount / summary.totalCargosAmount) * 100
                    : 0
                }%`,
              }}
              title={`Nivel 1 (1:1): ${formatClp(summary.cargos1to1Amount)}`}
            />
            <div
              className="bg-sky-400 transition-all duration-500"
              style={{
                width: `${
                  summary.totalCargosAmount > 0
                    ? (summary.cargos1toNAmount / summary.totalCargosAmount) * 100
                    : 0
                }%`,
              }}
              title={`Nivel 2 (1:N): ${formatClp(summary.cargos1toNAmount)}`}
            />
            <div
              className="bg-slate-300 transition-all duration-500"
              style={{
                width: `${
                  summary.totalCargosAmount > 0
                    ? (summary.cargosNto1Amount / summary.totalCargosAmount) * 100
                    : 0
                }%`,
              }}
              title={`Nivel 2 Inverso (N:1): ${formatClp(summary.cargosNto1Amount)}`}
            />
            <div
              className="bg-violet-400 transition-all duration-500"
              style={{
                width: `${
                  summary.totalCargosAmount > 0
                    ? (summary.cargosManualAmount / summary.totalCargosAmount) * 100
                    : 0
                }%`,
              }}
              title={`Manual: ${formatClp(summary.cargosManualAmount)}`}
            />
            <div
              className="bg-rose-400 transition-all duration-500"
              style={{
                width: `${
                  summary.totalCargosAmount > 0
                    ? (summary.cargosHuerfanosAmount / summary.totalCargosAmount) * 100
                    : 0
                }%`,
              }}
              title={`Huérfanos: ${formatClp(summary.cargosHuerfanosAmount)}`}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              1:1 ({summary.cargos1to1Count} · {formatClp(summary.cargos1to1Amount)})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
              1:N Nómina ({summary.cargos1toNCount} · {formatClp(summary.cargos1toNAmount)})
            </span>
            {summary.cargosNto1Count > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                N:1 Fraccionado ({summary.cargosNto1Count} · {formatClp(summary.cargosNto1Amount)})
              </span>
            )}
            {summary.cargosManualCount > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-400" />
                Manual ({summary.cargosManualCount} · {formatClp(summary.cargosManualAmount)})
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
              Huérfanos ({summary.cargosHuerfanosCount} · {formatClp(summary.cargosHuerfanosAmount)})
            </span>
          </div>
        </div>
      </div>

      {/* Fix 2: Informative Banner for Early-January (Jan 1–10) Prior-Year Carryover Orphans */}
      {summary.earlyJanOrphansCount > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 border-l-4 border-l-amber-500 bg-white px-5 py-3.5 text-xs text-slate-700 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-amber-50 p-1.5 text-amber-600 shrink-0 mt-0.5">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <p className="font-bold text-[#0A1128]">
                Posible arrastre de diciembre del año anterior ({summary.earlyJanOrphansCount}{' '}
                cargo{summary.earlyJanOrphansCount > 1 ? 's' : ''} por{' '}
                <span className="tabular-nums">{formatClp(summary.earlyJanOrphansAmount)}</span>)
              </p>
              <p className="mt-0.5 text-slate-600">
                Estos cargos huérfanos tienen fecha entre el <strong>1 y el 10 de enero</strong>. En
                comunidades chilenas suelen corresponder a liquidaciones o cuentas devengadas en
                diciembre del año anterior que no figuran en el Excel de egresos del año actual.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('excepciones')}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-1.5 font-semibold text-[#0A1128] transition hover:border-[#0A1128] hover:bg-slate-50 shrink-0"
          >
            Revisar en Excepciones
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 4 KPI CARDS — Uniform Pure White Architectural Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div
          onClick={() => onNavigateTab('consolidado')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#0A1128]/40 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Egresos CF Conciliados
            </span>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#0A1128] tabular-nums">
            {summary.egresosConciliadosCount}{' '}
            <span className="text-sm font-normal text-slate-400">
              / {summary.totalEgresosCount}
            </span>
          </div>
          <div className="mt-1 text-sm font-semibold text-emerald-700 tabular-nums">
            {formatClp(summary.egresosConciliadosAmount)}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Con <strong>N° Cartola</strong> asignado y respaldado en banco
          </p>
        </div>

        <div
          onClick={() => onNavigateTab('excepciones')}
          className={`cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#0A1128]/40 hover:shadow-md ${
            summary.cargosHuerfanosCount > 0 ? 'border-l-4 border-l-rose-500' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cargos Huérfanos (Banco)
            </span>
            <div className="rounded-xl bg-rose-50 p-2 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#0A1128] tabular-nums">
            {summary.cargosHuerfanosCount}
          </div>
          <div className="mt-1 text-sm font-semibold text-rose-600 tabular-nums">
            {formatClp(summary.cargosHuerfanosAmount)}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Pagos en cartola sin egreso correspondiente en ComunidadFeliz
          </p>
        </div>

        <div
          onClick={() => onNavigateTab('excepciones')}
          className="cursor-pointer rounded-2xl border border-slate-200 border-l-4 border-l-amber-400 bg-white p-5 shadow-sm transition hover:border-[#0A1128]/40 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Egresos Sin Cartola (CF)
            </span>
            <div className="rounded-xl bg-amber-50 p-2 text-amber-600">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#0A1128] tabular-nums">
            {summary.egresosPendientesCount}
          </div>
          <div className="mt-1 text-sm font-semibold text-amber-700 tabular-nums">
            {formatClp(summary.egresosPendientesAmount)}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Registros con <code className="font-mono text-slate-700">N° Cartola = NULL</code> (en tránsito o no cobrados)
          </p>
        </div>

        <div
          onClick={() => onNavigateTab('fondo_reserva')}
          className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-[#0A1128]/40 hover:shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Fondo de Reserva (Patrimonio)
            </span>
            <div className="rounded-xl bg-slate-100 p-2 text-[#0A1128]">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2.5 text-2xl font-extrabold text-[#0A1128] tabular-nums">
            {formatClp(summary.fondoReservaConciliadoAmount)}
          </div>
          <div className="mt-1 text-sm font-semibold text-slate-600 tabular-nums">
            {summary.fondoReservaConciliadoCount} partidas conciliadas
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Pagado contra patrimonio (no incide en prorrateo de gasto común)
          </p>
        </div>
      </div>

      {/* MONTHLY VISUAL CHART (Ene - Dic) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-5">
          <div>
            <h3 className="flex items-center gap-2 font-bold text-[#0A1128]">
              <TrendingUp className="h-4 w-4 text-[#1e3a5f]" />
              Evolución Mensual de Cargos Bancarios (Enero – Diciembre)
            </h3>
            <p className="text-xs text-slate-500">
              Haz clic en cualquier mes para inspeccionar sus partidas en el Consolidado
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#1e3a5f]" />
              Conciliados
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-400" />
              Huérfanos
            </span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2 items-end h-44 pt-4">
          {summary.monthly.map((m, idx) => {
            const totalHeightPct =
              m.totalCargosAmount > 0
                ? Math.max(8, (m.totalCargosAmount / maxMonthAmount) * 100)
                : 0;
            const concHeightPct =
              m.totalCargosAmount > 0
                ? (m.cargosConciliadosAmount / m.totalCargosAmount) * 100
                : 0;
            const orphanHeightPct = 100 - concHeightPct;

            return (
              <button
                key={m.mes}
                type="button"
                onClick={() => onNavigateTab('consolidado', m.mes)}
                className="group flex flex-col items-center h-full justify-end focus:outline-none"
                title={`${m.mesNombre}: ${formatClp(m.totalCargosAmount)} (${m.cuadraturaCountPct.toFixed(
                  0
                )}% cuadratura · ${m.cargosHuerfanosCount} huérfanos)`}
              >
                <div className="text-[10px] font-semibold text-slate-500 mb-1 opacity-0 group-hover:opacity-100 transition tabular-nums">
                  {m.totalCargosCount > 0 ? `${m.cuadraturaCountPct.toFixed(0)}%` : '—'}
                </div>
                <div
                  className="w-full max-w-[36px] rounded-t-md overflow-hidden flex flex-col justify-end bg-slate-100 transition group-hover:ring-2 group-hover:ring-[#1e3a5f]/40"
                  style={{ height: `${totalHeightPct}%`, minHeight: m.totalCargosCount > 0 ? '10px' : '4px' }}
                >
                  {m.cargosHuerfanosAmount > 0 && (
                    <div
                      className="w-full bg-rose-400 border-b border-white/70"
                      style={{ height: `${Math.max(10, orphanHeightPct)}%` }}
                    />
                  )}
                  {m.cargosConciliadosAmount > 0 && (
                    <div
                      className="w-full bg-[#1e3a5f] flex-1 transition-colors group-hover:bg-[#0A1128]"
                      style={{ height: `${concHeightPct}%` }}
                    />
                  )}
                </div>
                <div className="mt-2 text-[11px] font-semibold text-slate-600 group-hover:text-[#0A1128]">
                  {MONTH_SHORT[idx]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* MONTHLY TABLE */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="flex items-center gap-2 font-bold text-[#0A1128]">
            <Layers className="h-4 w-4 text-[#1e3a5f]" />
            Cuadratura Detallada por Mes
          </h3>
          <span className="text-xs text-slate-500">
            Gasto Operacional Conciliado:{' '}
            <strong className="text-slate-800 tabular-nums">
              {formatClp(summary.gastoOperacionalConciliadoAmount)}
            </strong>{' '}
            · Fondo de Reserva:{' '}
            <strong className="text-[#0A1128] tabular-nums">
              {formatClp(summary.fondoReservaConciliadoAmount)}
            </strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">Mes</th>
                <th className="px-3 py-3 font-semibold text-right">Cargos Banco</th>
                <th className="px-3 py-3 font-semibold text-right">Total Cargos ($)</th>
                <th className="px-3 py-3 font-semibold text-center">1:1 / 1:N / N:1 / Man</th>
                <th className="px-3 py-3 font-semibold text-right">Huérfanos</th>
                <th className="px-3 py-3 font-semibold text-right">% Cuadratura</th>
                <th className="px-3 py-3 font-semibold text-right">CF Sin Cartola</th>
                <th className="px-4 py-3 font-semibold text-right">Fondo Reserva ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.monthly
                .filter((m) => m.totalCargosCount > 0 || m.totalEgresosCount > 0)
                .map((m) => (
                  <tr
                    key={m.mes}
                    onClick={() => onNavigateTab('consolidado', m.mes)}
                    className="cursor-pointer hover:bg-slate-50/90 transition"
                  >
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{m.mesNombre}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {m.totalCargosCount}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-900">
                      {formatClp(m.totalCargosAmount)}
                    </td>
                    <td className="px-3 py-2.5 text-center tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-800">
                          {m.cargos1to1Count}
                        </span>
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-800">
                          {m.cargos1toNCount}
                        </span>
                        {m.cargosNto1Count > 0 && (
                          <span className="rounded bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-800">
                            {m.cargosNto1Count}
                          </span>
                        )}
                        {m.cargosManualCount > 0 && (
                          <span className="rounded bg-teal-100 px-1.5 py-0.5 font-semibold text-teal-800">
                            {m.cargosManualCount}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {m.cargosHuerfanosCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
                          {m.cargosHuerfanosCount} ({formatClp(m.cargosHuerfanosAmount)})
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-medium">0</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span
                        className={`font-bold ${
                          m.cuadraturaCountPct === 100
                            ? 'text-emerald-700'
                            : m.cuadraturaCountPct >= 85
                            ? 'text-amber-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {m.cuadraturaCountPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {m.egresosPendientesCount > 0 ? (
                        <span className="text-amber-700 font-medium">
                          {m.egresosPendientesCount} ({formatClp(m.egresosPendientesAmount)})
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-indigo-700">
                      {m.fondoReservaConciliadoAmount > 0
                        ? formatClp(m.fondoReservaConciliadoAmount)
                        : '—'}
                    </td>
                  </tr>
                ))}
            </tbody>
            <tfoot className="bg-[#0A1128] text-white font-semibold">
              <tr>
                <td className="px-4 py-3">TOTAL ANUAL</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {summary.totalCargosCount}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {formatClp(summary.totalCargosAmount)}
                </td>
                <td className="px-3 py-3 text-center tabular-nums">
                  {summary.cargos1to1Count} / {summary.cargos1toNCount} /{' '}
                  {summary.cargosNto1Count} / {summary.cargosManualCount}
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-rose-300">
                  {summary.cargosHuerfanosCount} ({formatClp(summary.cargosHuerfanosAmount)})
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-emerald-300">
                  {summary.cuadraturaCountPct.toFixed(1)}%
                </td>
                <td className="px-3 py-3 text-right tabular-nums text-amber-300">
                  {summary.egresosPendientesCount} ({formatClp(summary.egresosPendientesAmount)})
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-indigo-300">
                  {formatClp(summary.fondoReservaConciliadoAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
