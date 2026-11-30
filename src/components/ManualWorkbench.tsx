import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Link2,
  Search,
  Sparkles,
} from 'lucide-react';
import { computeGlosaSimilarity } from '../engine/fuzzy';
import { ReconciliationResult } from '../types/reconciliation';
import {
  daysBetween,
  formatClp,
  formatDateCl,
  getMonthName,
  isEarlyJanuaryCarryoverDate,
} from '../utils/normalizers';

interface ManualWorkbenchProps {
  result: ReconciliationResult;
  onManualMatch: (cargoIds: string[], egresoIds: string[], note: string) => void;
}

/**
 * Fix D: Supports full 1:1, 1:N, N:1 (split TEF transfers -> 1 CF egreso), and N:M manual reconciliation!
 */
export const ManualWorkbench: React.FC<ManualWorkbenchProps> = ({
  result,
  onManualMatch,
}) => {
  const orphans = useMemo(
    () =>
      result.cargos
        .filter((c) => c.status === 'huerfano')
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [result.cargos]
  );

  const pendingEgresos = useMemo(
    () =>
      result.egresos
        .filter((e) => e.status === 'pendiente' || e.numeroCartola === null)
        .sort((a, b) => a.fechaGiro.localeCompare(b.fechaGiro)),
    [result.egresos]
  );

  const [selectedCargoIds, setSelectedCargoIds] = useState<string[]>(
    orphans[0] ? [orphans[0].id] : []
  );
  const [selectedEgresoIds, setSelectedEgresoIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [cargoSearch, setCargoSearch] = useState('');
  const [egresoSearch, setEgresoSearch] = useState('');

  // Keep selections valid when lists change after matching
  React.useEffect(() => {
    const validOrphanIds = new Set(orphans.map((o) => o.id));
    setSelectedCargoIds((prev) => {
      const cleaned = prev.filter((id) => validOrphanIds.has(id));
      if (cleaned.length === 0 && orphans.length > 0) return [orphans[0].id];
      return cleaned;
    });
  }, [orphans]);

  React.useEffect(() => {
    const validPendingIds = new Set(pendingEgresos.map((e) => e.id));
    setSelectedEgresoIds((prev) => prev.filter((id) => validPendingIds.has(id)));
  }, [pendingEgresos]);

  const selectedCargos = useMemo(
    () => orphans.filter((o) => selectedCargoIds.includes(o.id)),
    [orphans, selectedCargoIds]
  );

  const selectedEgresos = useMemo(
    () => pendingEgresos.filter((e) => selectedEgresoIds.includes(e.id)),
    [pendingEgresos, selectedEgresoIds]
  );

  const filteredOrphans = useMemo(() => {
    const q = cargoSearch.trim().toLowerCase();
    if (!q) return orphans;
    return orphans.filter((c) =>
      `${c.id} ${c.numeroCartola} ${c.glosa} ${c.monto} ${c.fecha}`.toLowerCase().includes(q)
    );
  }, [orphans, cargoSearch]);

  const primaryCargo = selectedCargos[0] ?? null;
  const selectedCargosSum = selectedCargos.reduce((acc, c) => acc + c.monto, 0);
  const selectedEgresosSum = selectedEgresos.reduce((acc, e) => acc + e.monto, 0);
  const diff = selectedCargosSum - selectedEgresosSum;

  const uniqueCartolasPreview = useMemo(
    () => Array.from(new Set(selectedCargos.map((c) => c.numeroCartola))).join(', '),
    [selectedCargos]
  );

  // Rank pending egresos by relevance to the selected cargo(s)!
  const rankedPendingEgresos = useMemo(() => {
    const q = egresoSearch.trim().toLowerCase();
    const filtered = pendingEgresos.filter((e) => {
      if (!q) return true;
      return `${e.id} ${e.concepto} ${e.proveedor} ${e.folio} ${e.monto}`
        .toLowerCase()
        .includes(q);
    });

    if (!primaryCargo) {
      return filtered.map((e) => ({ egreso: e, score: 0, dayDiff: 999, fuzzy: 0 }));
    }

    const combinedGlosa = selectedCargos.map((c) => c.glosa).join(' ');

    return filtered
      .map((e) => {
        const dayDiff = Math.min(
          ...selectedCargos.map((c) => daysBetween(c.fecha, e.fechaGiro))
        );
        const fuzzy = computeGlosaSimilarity(
          combinedGlosa,
          `${e.concepto} ${e.proveedor}`
        ).score;
        const sameMonthBonus = selectedCargos.some((c) => c.mes === e.mes) ? 30 : 0;
        const targetAmt = selectedCargosSum > 0 ? selectedCargosSum : primaryCargo.monto;
        const amountRatio = Math.min(targetAmt, e.monto) / Math.max(targetAmt, e.monto);
        const amountBonus = amountRatio > 0.95 ? 45 : e.monto < targetAmt ? 10 : 0;
        const dateBonus = Math.max(0, 25 - dayDiff * 2);
        const score = sameMonthBonus + amountBonus + dateBonus + fuzzy * 60;
        return { egreso: e, score, dayDiff, fuzzy };
      })
      .sort((a, b) => b.score - a.score);
  }, [pendingEgresos, primaryCargo, selectedCargos, selectedCargosSum, egresoSearch]);

  const toggleCargo = (id: string) => {
    setSelectedCargoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleEgreso = (id: string) => {
    setSelectedEgresoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const canConfirm = selectedCargoIds.length > 0 && selectedEgresoIds.length > 0;

  const handleConfirm = () => {
    if (!canConfirm) return;
    onManualMatch(selectedCargoIds, selectedEgresoIds, note);
    setSelectedCargoIds([]);
    setSelectedEgresoIds([]);
    setNote('');
  };

  return (
    <div className="space-y-5">
      {/* Header Status */}
      {orphans.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shrink-0">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-emerald-950">
              ¡100% de los Cargos Bancarios Conciliados!
            </h2>
            <p className="text-sm text-emerald-800">
              No quedan cargos huérfanos por auditar. Todos los pagos registrados en las cartolas
              bancarias tienen respaldo en ComunidadFeliz con su N° de Cartola asignado.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-rose-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-700">
                <AlertTriangle className="h-4 w-4" />
                Mesa de Auditoría y Conciliación Manual (1:1 · 1:N · N:1 · N:M)
              </div>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                {orphans.length} Cargo{orphans.length > 1 ? 's' : ''} Huérfano
                {orphans.length > 1 ? 's' : ''} por Auditar ({formatClp(result.summary.cargosHuerfanosAmount)})
              </h2>
              <p className="text-xs text-slate-600">
                Marca <strong>1 o varios cargos bancarios</strong> a la izquierda (ej. 2 transferencias divididas por tope TEF) y{' '}
                <strong>1 o varios egresos</strong> a la derecha para vincularlos y asignarles el N° de Cartola.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Active Manual Match Calculator Bar */}
      {(orphans.length > 0 || pendingEgresos.length > 0) && (
        <div className="rounded-2xl border-2 border-[#0A1128]/25 bg-brand-50/70 p-4 shadow-sm">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 flex-1">
              <div className="rounded-xl bg-white border border-[#C0C0C0]/80 shadow-sm px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase text-brand-700">
                  Cargos Marcados ({selectedCargoIds.length})
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums">
                  {formatClp(selectedCargosSum)}
                </div>
                <div
                  className="truncate text-[11px] text-slate-500"
                  title={uniqueCartolasPreview}
                >
                  {selectedCargoIds.length === 0
                    ? 'Marca 1 o más cargos a la izquierda'
                    : `Cartola: ${uniqueCartolasPreview}`}
                </div>
              </div>

              <div className="rounded-xl bg-white border border-[#C0C0C0]/80 shadow-sm px-3.5 py-2.5">
                <div className="text-[11px] font-semibold uppercase text-emerald-700">
                  Egresos CF Marcados ({selectedEgresoIds.length})
                </div>
                <div className="mt-0.5 text-lg font-extrabold text-emerald-800 tabular-nums">
                  {formatClp(selectedEgresosSum)}
                </div>
                <div className="text-[11px] text-slate-500">
                  {selectedEgresoIds.length === 0
                    ? 'Marca 1 o más egresos a la derecha'
                    : `Relación ${selectedCargoIds.length}:${selectedEgresoIds.length}`}
                </div>
              </div>

              <div
                className={`rounded-xl border px-3.5 py-2.5 ${
                  !canConfirm
                    ? 'bg-white border-slate-200'
                    : diff === 0
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div
                  className={`text-[11px] font-semibold uppercase ${
                    canConfirm && diff === 0 ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  Diferencia de Cuadratura
                </div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums">
                  {!canConfirm
                    ? '—'
                    : diff === 0
                    ? '$0 · Cuadre Exacto ✓'
                    : formatClp(diff)}
                </div>
                <div
                  className={`text-[11px] ${
                    canConfirm && diff === 0 ? 'text-emerald-100' : 'text-slate-500'
                  }`}
                >
                  {canConfirm && diff !== 0
                    ? 'Puedes vincular dejando nota de ajuste'
                    : '∑ Cargos Banco − ∑ Egresos CF'}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nota de auditoría (opcional)..."
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-800 w-full sm:w-52 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!canConfirm}
                onClick={handleConfirm}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#B80068] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#990056] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
              >
                <Link2 className="h-4 w-4" />
                Vincular y Asignar N° Cartola
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SPLIT WORKBENCH: LEFT ORPHANS (multi-select!) | RIGHT PENDING CF EGRESOS (multi-select!) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* LEFT: Cargos Huérfanos */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-rose-50/50 px-4 py-3">
            <div className="flex items-center gap-2 font-bold text-sm text-rose-900">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Cargos Huérfanos ({orphans.length})
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={cargoSearch}
                onChange={(e) => setCargoSearch(e.target.value)}
                placeholder="Filtrar cargos..."
                className="w-40 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {filteredOrphans.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No existen cargos bancarios sin respaldo.
              </div>
            ) : (
              filteredOrphans.map((c) => {
                const checked = selectedCargoIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-start gap-3 px-4 py-3.5 cursor-pointer transition ${
                      checked
                        ? 'bg-blue-50 border-l-4 border-l-blue-600'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCargo(c.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-blue-800 bg-blue-100/80 px-1.5 py-0.5 rounded">
                          {c.numeroCartola}
                        </span>
                        <span className="text-xs font-semibold text-slate-600 tabular-nums">
                          {formatDateCl(c.fecha)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {getMonthName(c.mes)} · {c.id}
                        </span>
                        {isEarlyJanuaryCarryoverDate(c.fecha) && (
                          <span className="rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Posible arrastre Dic. año ant.
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-900">
                        {c.glosa}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {c.sourceFile} / {c.sourceSheet} (fila {c.sourceRow})
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-rose-700 tabular-nums shrink-0">
                      {formatClp(c.monto)}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: Egresos ComunidadFeliz Pendientes (numero_cartola IS NULL) */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-amber-50/50 px-4 py-3">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-950">
              <Clock className="h-4 w-4 text-amber-600" />
              Egresos CF Sin Cartola ({pendingEgresos.length})
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={egresoSearch}
                onChange={(e) => setEgresoSearch(e.target.value)}
                placeholder="Filtrar egresos..."
                className="w-40 rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 py-1 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {rankedPendingEgresos.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No quedan egresos pendientes en ComunidadFeliz.
              </div>
            ) : (
              rankedPendingEgresos.map(({ egreso: e, score, fuzzy, dayDiff }) => {
                const checked = selectedEgresoIds.includes(e.id);
                const isSuggested = selectedCargoIds.length > 0 && score >= 55;
                return (
                  <label
                    key={e.id}
                    className={`flex items-start gap-3 px-4 py-3.5 cursor-pointer transition ${
                      checked ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEgreso(e.id)}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-700 tabular-nums">
                          {e.hasExactDate ? formatDateCl(e.fechaGiro) : getMonthName(e.mes)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            e.esFondoReserva
                              ? 'bg-indigo-100 text-indigo-800'
                              : e.esOtroFondo
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {e.tipo}
                        </span>
                        {isSuggested && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                            <Sparkles className="h-2.5 w-2.5" />
                            Candidato sugerido
                            {fuzzy > 0.3 ? ` (${Math.round(fuzzy * 100)}% glosa)` : ''}
                            {dayDiff <= 3 ? ` · Δ${dayDiff}d` : ''}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-900">
                        {e.concepto}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {e.proveedor || 'Sin proveedor'}
                        {e.folio ? ` · Doc: ${e.folio}` : ''} · {e.id}
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 tabular-nums shrink-0">
                      {formatClp(e.monto)}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
