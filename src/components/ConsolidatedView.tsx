import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  GitMerge,
  Link2,
  Search,
  Split,
  Undo2,
  XCircle,
} from 'lucide-react';
import { MONTH_NAMES, ReconciliationResult } from '../types/reconciliation';
import { formatClp, formatDateCl, getMonthName } from '../utils/normalizers';

interface ConsolidatedViewProps {
  result: ReconciliationResult;
  initialMonth?: number; // 0 = all
  onUnmatch: (matchId: string) => void;
}

type SubTab = 'pareos' | 'egresos_cf' | 'cargos_banco';

export const ConsolidatedView: React.FC<ConsolidatedViewProps> = ({
  result,
  initialMonth = 0,
  onUnmatch,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('pareos');
  const [monthFilter, setMonthFilter] = useState<number>(initialMonth);
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [tipoFilter, setTipoFilter] = useState<string>('todos');
  const [search, setSearch] = useState('');

  React.useEffect(() => {
    setMonthFilter(initialMonth);
  }, [initialMonth]);

  const cargoMap = useMemo(
    () => new Map(result.cargos.map((c) => [c.id, c])),
    [result.cargos]
  );
  const egresoMap = useMemo(
    () => new Map(result.egresos.map((e) => [e.id, e])),
    [result.egresos]
  );

  const q = search.trim().toLowerCase();

  const filteredMatches = useMemo(() => {
    return result.matches.filter((m) => {
      if (monthFilter > 0 && m.mes !== monthFilter) return false;
      if (statusFilter === '1:1' && m.type !== '1:1') return false;
      if (statusFilter === '1:N' && m.type !== '1:N') return false;
      if (statusFilter === 'N:1' && m.type !== 'N:1') return false;
      if (statusFilter === 'manual' && m.type !== 'manual') return false;

      const cargos = m.cargoIds.map((id) => cargoMap.get(id)).filter(Boolean);
      const egresos = m.egresoIds.map((id) => egresoMap.get(id)).filter(Boolean);

      if (tipoFilter === 'fondo_reserva' && !egresos.some((e) => e?.esFondoReserva)) {
        return false;
      }
      if (tipoFilter === 'otros_fondos' && !egresos.some((e) => e?.esOtroFondo)) {
        return false;
      }
      if (
        tipoFilter === 'operacional' &&
        !egresos.some((e) => e && !e.esFondoReserva && !e.esOtroFondo)
      ) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        m.id,
        m.numeroCartola,
        String(m.cargoMonto),
        ...cargos.map((c) => `${c?.id ?? ''} ${c?.glosa ?? ''}`),
        ...egresos.map((e) => `${e?.id ?? ''} ${e?.concepto ?? ''} ${e?.proveedor ?? ''} ${e?.folio ?? ''}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [result.matches, monthFilter, statusFilter, tipoFilter, q, cargoMap, egresoMap]);

  const filteredEgresos = useMemo(() => {
    return result.egresos.filter((e) => {
      if (monthFilter > 0 && e.mes !== monthFilter) return false;
      if (statusFilter === 'conciliado' && e.numeroCartola === null) return false;
      if (statusFilter === 'pendiente' && e.numeroCartola !== null) return false;
      if (tipoFilter === 'fondo_reserva' && !e.esFondoReserva) return false;
      if (tipoFilter === 'otros_fondos' && !e.esOtroFondo) return false;
      if (tipoFilter === 'operacional' && (e.esFondoReserva || e.esOtroFondo)) return false;
      if (!q) return true;
      const hay = `${e.id} ${e.concepto} ${e.proveedor} ${e.folio} ${e.numeroCartola ?? ''} ${e.monto}`.toLowerCase();
      return hay.includes(q);
    });
  }, [result.egresos, monthFilter, statusFilter, tipoFilter, q]);

  const filteredCargos = useMemo(() => {
    return result.cargos.filter((c) => {
      if (monthFilter > 0 && c.mes !== monthFilter) return false;
      if (statusFilter === 'conciliado' && c.status !== 'conciliado') return false;
      if (statusFilter === 'huerfano' && c.status !== 'huerfano') return false;
      if (!q) return true;
      const hay = `${c.id} ${c.numeroCartola} ${c.glosa} ${c.monto} ${c.matchedEgresoIds.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [result.cargos, monthFilter, statusFilter, q]);

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Filters */}
      <div className="rounded-2xl border border-[#C0C0C0]/80 bg-white p-4 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex rounded-xl bg-[#F4F6F9] border border-[#C0C0C0]/60 p-1">
            <button
              type="button"
              onClick={() => {
                setSubTab('pareos');
                setStatusFilter('todos');
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                subTab === 'pareos'
                  ? 'bg-[#0A1128] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              Pareos Confirmados ({result.matches.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('egresos_cf');
                setStatusFilter('todos');
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                subTab === 'egresos_cf'
                  ? 'bg-[#0A1128] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              Egresos CF + N° Cartola ({result.egresos.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSubTab('cargos_banco');
                setStatusFilter('todos');
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                subTab === 'cargos_banco'
                  ? 'bg-[#0A1128] text-white shadow-sm'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              Cargos Bancarios ({result.cargos.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar glosa, monto, cartola..."
                className="w-56 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              <option value={0}>Todos los meses (12)</option>
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>

            {subTab === 'pareos' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="todos">Todos los niveles</option>
                <option value="1:1">Nivel 1 · Exacto 1:1</option>
                <option value="1:N">Nivel 2 · Agrupado 1:N</option>
                <option value="N:1">Nivel 2 Inverso · N:1 (TEF)</option>
                <option value="manual">Conciliación Manual</option>
              </select>
            )}

            {subTab === 'egresos_cf' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="todos">Todos los estados</option>
                <option value="conciliado">Con N° Cartola (Conciliados)</option>
                <option value="pendiente">Sin N° Cartola (Pendientes)</option>
              </select>
            )}

            {subTab === 'cargos_banco' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="todos">Todos los cargos</option>
                <option value="conciliado">Conciliados</option>
                <option value="huerfano">Huérfanos (Sin respaldo)</option>
              </select>
            )}

            {subTab !== 'cargos_banco' && (
              <select
                value={tipoFilter}
                onChange={(e) => setTipoFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="todos">Todos los tipos</option>
                <option value="operacional">Gasto Operacional</option>
                <option value="fondo_reserva">Fondo de Reserva</option>
                <option value="otros_fondos">Otros Fondos / Terceros</option>
              </select>
            )}
          </div>
        </div>
      </div>

      {/* VIEW 1: PAREOS (MATCH GROUPS 1:1, 1:N, N:1 & MANUAL N:M) */}
      {subTab === 'pareos' && (
        <div className="space-y-3">
          {filteredMatches.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No hay pareos que coincidan con los filtros seleccionados.
            </div>
          ) : (
            filteredMatches.map((m) => {
              const cargos = m.cargoIds
                .map((id) => cargoMap.get(id))
                .filter((c): c is NonNullable<typeof c> => Boolean(c));
              const egresos = m.egresoIds
                .map((id) => egresoMap.get(id))
                .filter((e): e is NonNullable<typeof e> => Boolean(e));

              if (cargos.length === 0) return null;

              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-700">{m.id}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                          m.type === '1:N'
                            ? 'bg-indigo-100 text-indigo-800'
                            : m.type === 'N:1'
                            ? 'bg-violet-100 text-violet-800'
                            : m.type === 'manual'
                            ? 'bg-teal-100 text-teal-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {m.type === '1:N' ? (
                          <GitMerge className="h-3 w-3" />
                        ) : m.type === 'N:1' ? (
                          <Split className="h-3 w-3" />
                        ) : (
                          <Link2 className="h-3 w-3" />
                        )}
                        {m.type === '1:N'
                          ? `Nivel 2 · Agrupado 1:${egresos.length}`
                          : m.type === 'N:1'
                          ? `Inverso · ${cargos.length}:1 (TEF)`
                          : m.type === 'manual'
                          ? `Manual (${cargos.length}:${egresos.length})`
                          : 'Nivel 1 · 1:1'}
                      </span>
                      <span className="rounded-md bg-brand-50 border border-brand-200 px-2 py-0.5 font-mono font-bold text-brand-700">
                        N° Cartola: {m.numeroCartola}
                      </span>
                      <span className="text-slate-500">{m.reason}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-emerald-700 font-semibold">
                        Confianza {m.confidence}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onUnmatch(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#C0C0C0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0A1128] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Undo2 className="h-3 w-3" />
                        Deshacer
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 divide-y divide-slate-100 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                    {/* Left: 1 or N Bank Charges */}
                    <div className="p-4 lg:col-span-5 bg-brand-50/20">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-brand-700">
                          {cargos.length === 1
                            ? `Cargo Bancario (${cargos[0].id})`
                            : `${cargos.length} Cargos Bancarios`}
                        </span>
                        {cargos.length > 1 && (
                          <span className="text-xs font-bold text-violet-700 tabular-nums">
                            ∑ = {formatClp(m.cargoMonto)}
                          </span>
                        )}
                      </div>
                      <div className="space-y-2">
                        {cargos.map((cargo) => (
                          <div
                            key={cargo.id}
                            className={`flex items-start justify-between gap-3 ${
                              cargos.length > 1
                                ? 'rounded-xl border border-blue-100 bg-white px-3 py-2 text-xs'
                                : ''
                            }`}
                          >
                            <div>
                              <div className="text-sm font-semibold text-slate-900">
                                {cargo.glosa}
                              </div>
                              <div className="mt-0.5 text-xs text-slate-500">
                                Fecha: <strong>{formatDateCl(cargo.fecha)}</strong> ·{' '}
                                {getMonthName(cargo.mes)}
                                {cargos.length > 1 ? ` · ${cargo.numeroCartola}` : ''}
                              </div>
                            </div>
                            <div className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
                              {formatClp(cargo.monto)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Right: 1 or M CF Egresos */}
                    <div className="p-4 lg:col-span-7">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          ComunidadFeliz · {egresos.length} Egreso
                          {egresos.length > 1 ? 's' : ''} Vinculado
                          {egresos.length > 1 ? 's' : ''}
                        </span>
                        {(egresos.length > 1 || m.diferencia !== 0) && (
                          <span className="text-xs font-bold text-indigo-700 tabular-nums">
                            ∑ = {formatClp(m.egresosSuma)}{' '}
                            {m.diferencia === 0
                              ? '✓ Exacto'
                              : `(Δ ${formatClp(m.diferencia)})`}
                          </span>
                        )}
                      </div>

                      <div className="space-y-2">
                        {egresos.map((eg) => (
                          <div
                            key={eg.id}
                            className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-[11px] text-slate-500">
                                  {eg.id}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {eg.concepto}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    eg.esFondoReserva
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : eg.esOtroFondo
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-slate-200/70 text-slate-700'
                                  }`}
                                >
                                  {eg.tipo}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                Giro:{' '}
                                <strong>
                                  {eg.hasExactDate
                                    ? formatDateCl(eg.fechaGiro)
                                    : `${getMonthName(eg.mes)} (sin día exacto)`}
                                </strong>
                                {eg.proveedor ? ` · ${eg.proveedor}` : ''}
                                {eg.folio ? ` · Doc: ${eg.folio}` : ''}
                              </div>
                            </div>
                            <div className="font-bold text-slate-900 tabular-nums shrink-0">
                              {formatClp(eg.monto)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* VIEW 2: EGRESOS COMUNIDADFELIZ + COLUMNA N° CARTOLA */}
      {subTab === 'egresos_cf' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 font-semibold">Mes</th>
                  <th className="px-3 py-3 font-semibold">Fecha Giro</th>
                  <th className="px-3 py-3 font-semibold">Proveedor</th>
                  <th className="px-3 py-3 font-semibold">Concepto</th>
                  <th className="px-3 py-3 font-semibold">Tipo</th>
                  <th className="px-3 py-3 font-semibold text-right">Monto</th>
                  <th className="px-3 py-3 font-semibold bg-brand-50/80 text-brand-900 border-l border-brand-100">
                    N° Cartola (Asignado)
                  </th>
                  <th className="px-3 py-3 font-semibold">Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEgresos.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                      {getMonthName(e.mes)}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums whitespace-nowrap text-slate-700">
                      {e.hasExactDate ? formatDateCl(e.fechaGiro) : `${getMonthName(e.mes)} (mes)`}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 max-w-[180px] truncate">
                      {e.proveedor || '—'}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900 max-w-[280px]">
                      <div className="truncate" title={e.concepto}>
                        {e.concepto}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          e.esFondoReserva
                            ? 'bg-indigo-100 text-indigo-800'
                            : e.esOtroFondo
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {e.tipo}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatClp(e.monto)}
                    </td>
                    <td className="px-3 py-2.5 border-l border-brand-100 bg-brand-50/20 whitespace-nowrap">
                      {e.numeroCartola ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-brand-100 px-2 py-0.5 font-mono font-bold text-brand-800">
                          <CheckCircle2 className="h-3 w-3" />
                          {e.numeroCartola}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          SIN CARTOLA
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">
                      {e.matchType ? (
                        <span className="font-semibold">{e.matchType}</span>
                      ) : (
                        <span className="text-slate-400">Pendiente</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredEgresos.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              Sin egresos para los filtros seleccionados.
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: CARGOS BANCARIOS (SOLO CARGOS) */}
      {subTab === 'cargos_banco' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3 font-semibold">ID</th>
                  <th className="px-3 py-3 font-semibold">N° Cartola</th>
                  <th className="px-3 py-3 font-semibold">Fecha</th>
                  <th className="px-3 py-3 font-semibold">Glosa Bancaria</th>
                  <th className="px-3 py-3 font-semibold text-right">Monto Cargo</th>
                  <th className="px-3 py-3 font-semibold">Estado</th>
                  <th className="px-3 py-3 font-semibold">Egresos CF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCargos.map((c) => (
                  <tr
                    key={c.id}
                    className={`hover:bg-slate-50/80 ${
                      c.status === 'huerfano' ? 'bg-rose-50/30' : ''
                    }`}
                  >
                    <td className="px-3 py-2.5 font-mono text-slate-500">{c.id}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-blue-800 whitespace-nowrap">
                      {c.numeroCartola}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums whitespace-nowrap text-slate-700">
                      {formatDateCl(c.fecha)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900 max-w-[320px]">
                      <div className="truncate" title={c.glosa}>
                        {c.glosa}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatClp(c.monto)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {c.status === 'conciliado' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          Conciliado ({c.matchType})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 font-semibold text-rose-800">
                          <XCircle className="h-3 w-3" />
                          Huérfano
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {c.matchedEgresoIds.length > 0
                        ? `${c.matchedEgresoIds.length} partida(s)`
                        : 'Sin respaldo'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filteredCargos.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              Sin cargos bancarios para los filtros seleccionados.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
