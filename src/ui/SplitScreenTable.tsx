import React, { useState } from 'react';
import { 
  CheckCircle, 
  HelpCircle, 
  Link, 
  Search, 
  ArrowRightLeft,
  ShieldCheck,
  AlertCircle,
  Copy,
  AlertTriangle
} from 'lucide-react';
import { 
  ConciliacionMatch, 
  ResultadoPipelineConciliacion 
} from '../models/schema.js';

interface SplitScreenTableProps {
  resultado: ResultadoPipelineConciliacion;
  onActualizarMatches: (nuevoResultado: ResultadoPipelineConciliacion) => void;
}

export const SplitScreenTable: React.FC<SplitScreenTableProps> = ({
  resultado,
  onActualizarMatches
}) => {
  const [activeTab, setActiveTab] = useState<'AUTO' | 'SPLIT' | 'DUPLICADOS' | 'EXCEPCIONES'>('AUTO');
  const [selectedBancos, setSelectedBancos] = useState<string[]>([]);
  const [selectedFolios, setSelectedFolios] = useState<string[]>([]);
  const [busquedaBanco, setBusquedaBanco] = useState('');
  const [busquedaErp, setBusquedaErp] = useState('');

  // -------------------------------------------------------------
  // CÁLCULOS DE SELECCIÓN EN TIEMPO REAL
  // -------------------------------------------------------------
  const sumaBancosSeleccionados = resultado.huerfanos_banco
    .filter((b) => selectedBancos.includes(b.id))
    .reduce((sum, b) => sum + b.saldo_por_conciliar, 0);

  const sumaFoliosSeleccionados = resultado.huerfanos_erp
    .filter((f) => selectedFolios.includes(f.id))
    .reduce((sum, f) => sum + f.saldo_pendiente, 0);

  const diferenciaSeleccion = Math.abs(sumaBancosSeleccionados - sumaFoliosSeleccionados);
  const puedeEnlazar = selectedBancos.length > 0 && selectedFolios.length > 0;

  const totalDuplicados = resultado.duplicados_banco.length + resultado.duplicados_erp.length;
  const foliosUnicosCount = resultado.folios_erp.filter((f) => !f.es_duplicado || f.indice_duplicado === 1).length;
  const foliosConciliadosCount = resultado.folios_erp.filter((f) => f.estado === 'CONCILIADO').length;
  const copiasErpAisladasCount = resultado.folios_erp.filter(
    (f) => f.es_duplicado && f.indice_duplicado > 1 && f.estado === 'EXCEPCION_BANCARIA'
  ).length;

  const handleConfirmarMatch = (matchId: string) => {
    const nuevosMatches = resultado.matches.map((m) =>
      m.id === matchId ? { ...m, confirmado: true } : m
    );
    onActualizarMatches({ ...resultado, matches: nuevosMatches });
  };

  const handleConfirmarTodos = () => {
    const nuevosMatches = resultado.matches.map((m) => ({ ...m, confirmado: true }));
    onActualizarMatches({ ...resultado, matches: nuevosMatches });
  };

  const handleEnlazarManual = () => {
    if (!puedeEnlazar) return;

    const bancosAfectados = resultado.huerfanos_banco.filter((b) => selectedBancos.includes(b.id));
    const foliosAfectados = resultado.huerfanos_erp.filter((f) => selectedFolios.includes(f.id));

    const nuevosMatches: ConciliacionMatch[] = [];
    const diffAjuste = sumaBancosSeleccionados - sumaFoliosSeleccionados;

    for (let i = 0; i < bancosAfectados.length; i++) {
      const b = bancosAfectados[i];
      for (let j = 0; j < foliosAfectados.length; j++) {
        const f = foliosAfectados[j];
        nuevosMatches.push({
          id: `manual_${b.id}_${f.id}_${Date.now()}`,
          movimiento_banco_id: b.id,
          movimiento_banco: b,
          folio_id: f.id,
          folio: f,
          monto_aplicado: Math.min(b.saldo_por_conciliar, f.saldo_pendiente),
          diferencia_ajuste: i === 0 && j === 0 ? diffAjuste : 0,
          metodo_match: 'MANUAL',
          confianza: 'ALTA',
          observacion:
            diffAjuste === 0
              ? 'Enlace manual exacto confirmado por el usuario.'
              : `Enlace manual con ajuste de diferencia de $${diffAjuste.toLocaleString('es-CL')}.`,
          confirmado: true,
          creado_el: new Date().toISOString()
        });
      }
    }

    const nuevosHuerfanosBanco = resultado.huerfanos_banco.filter((b) => !selectedBancos.includes(b.id));
    const nuevosHuerfanosErp = resultado.huerfanos_erp.filter((f) => !selectedFolios.includes(f.id));

    setSelectedBancos([]);
    setSelectedFolios([]);

    onActualizarMatches({
      ...resultado,
      matches: [...resultado.matches, ...nuevosMatches],
      huerfanos_banco: nuevosHuerfanosBanco,
      huerfanos_erp: nuevosHuerfanosErp
    });
  };

  return (
    <div className="space-y-4">
      {/* BARRA DE INTEGRIDAD Y TRAZABILIDAD (0% PÉRDIDA DE DATOS) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 text-emerald-700 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Integridad Garantizada (0% pérdida de datos):</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span>
            <b>Cartola:</b> {resultado.movimientos_banco.length} filas leídas ({resultado.matches.length} cruces | {resultado.huerfanos_banco.length} pendientes | {resultado.excepciones_banco.length + resultado.abonos_banco.length} abonos/excepciones)
          </span>
          <span className="text-slate-300">|</span>
          <span>
            <b>Egresos ERP:</b> {resultado.folios_erp.length} filas leídas ({foliosConciliadosCount} de {foliosUnicosCount} docs únicos conciliados | {resultado.huerfanos_erp.length} pendientes
            {copiasErpAisladasCount > 0 ? ` | ${copiasErpAisladasCount} copias repetidas aisladas` : ''})
          </span>
          {totalDuplicados > 0 && (
            <>
              <span className="text-slate-300">|</span>
              <span className="text-amber-700 font-semibold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> {totalDuplicados} registros duplicados marcados
              </span>
            </>
          )}
        </div>
      </div>

      {/* Selector de Pestañas de la Mesa de Trabajo */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3 gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('AUTO')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === 'AUTO'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Cruces Automáticos ({resultado.matches.length})
          </button>

          <button
            onClick={() => setActiveTab('SPLIT')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === 'SPLIT'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <ArrowRightLeft className="w-4 h-4" />
            Mesa Split-Screen (Pendientes: {resultado.huerfanos_banco.length} vs {resultado.huerfanos_erp.length})
          </button>

          <button
            onClick={() => setActiveTab('DUPLICADOS')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === 'DUPLICADOS'
                ? 'bg-amber-600 text-white shadow-sm'
                : totalDuplicados > 0
                ? 'bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Copy className="w-4 h-4" />
            Duplicados Detectados ({totalDuplicados})
          </button>

          <button
            onClick={() => setActiveTab('EXCEPCIONES')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
              activeTab === 'EXCEPCIONES'
                ? 'bg-sky-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <AlertCircle className="w-4 h-4" />
            Excepciones y Abonos ({resultado.excepciones_banco.length + resultado.abonos_banco.length})
          </button>
        </div>

        {activeTab === 'AUTO' && resultado.matches.some((m) => !m.confirmado) && (
          <button
            onClick={handleConfirmarTodos}
            className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1"
          >
            <CheckCircle className="w-3.5 h-3.5" /> Confirmar Todas las Sugerencias
          </button>
        )}
      </div>

      {/* PESTAÑA 1: CRUCES AUTOMÁTICOS */}
      {activeTab === 'AUTO' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5">Fecha</th>
                  <th className="p-3.5">Glosa Banco / Beneficiario</th>
                  <th className="p-3.5">Monto Cargo</th>
                  <th className="p-3.5">Folio & Proveedor ERP</th>
                  <th className="p-3.5">Método Match</th>
                  <th className="p-3.5">Confianza</th>
                  <th className="p-3.5 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {resultado.matches.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="p-3.5 whitespace-nowrap font-medium text-slate-900">
                      <div>{m.movimiento_banco?.fecha_movimiento}</div>
                      <div className="text-[10px] text-slate-400">Línea #{m.movimiento_banco?.orden_linea}</div>
                    </td>
                    <td className="p-3.5 max-w-xs truncate">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <span>{m.movimiento_banco?.destinatario_extraido}</span>
                        {m.movimiento_banco?.es_duplicado && (
                          <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] px-1.5 py-0.5 rounded font-bold">
                            ⚠️ {m.movimiento_banco.etiqueta_duplicado}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">{m.movimiento_banco?.glosa_original}</div>
                    </td>
                    <td className="p-3.5 font-bold text-rose-600 whitespace-nowrap">
                      <div>${m.monto_aplicado.toLocaleString('es-CL')}</div>
                      {m.diferencia_ajuste !== 0 && (
                        <div className="text-[10px] text-amber-600">
                          Ajuste: ${m.diferencia_ajuste.toLocaleString('es-CL')}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      {m.folio ? (
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-block bg-slate-100 text-slate-800 font-bold px-1.5 py-0.5 rounded">
                              #{m.folio.folio_texto || m.folio.numero_folio}
                            </span>
                            <span className="font-medium text-slate-700">{m.folio.proveedor}</span>
                            {m.folio.es_duplicado && (
                              <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] px-1.5 py-0.5 rounded font-bold">
                                ⚠️ {m.folio.etiqueta_duplicado}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Fecha Docto: {m.folio.fecha_docto} | Línea #{m.folio.orden_linea}
                          </div>
                          {m.observacion && (
                            <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-2" title={m.observacion}>
                              {m.observacion}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Sin folio específico</span>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span className="inline-block bg-sky-50 text-sky-700 border border-sky-200 font-medium px-2 py-0.5 rounded-full text-[10px]">
                        {m.metodo_match}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {m.confianza === 'ALTA' ? (
                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 font-semibold px-2 py-0.5 rounded-full text-[10px] inline-flex items-center gap-1">
                          <CheckCircle className="w-3 h-3" /> Alta
                        </span>
                      ) : (
                        <span className="text-amber-700 bg-amber-50 border border-amber-200 font-semibold px-2 py-0.5 rounded-full text-[10px] inline-flex items-center gap-1">
                          <HelpCircle className="w-3 h-3" /> Media
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      {!m.confirmado ? (
                        <button
                          onClick={() => handleConfirmarMatch(m.id)}
                          className="bg-emerald-500 hover:bg-emerald-600 text-white font-semibold px-2.5 py-1 rounded text-xs shadow-sm"
                        >
                          Aprobar
                        </button>
                      ) : (
                        <span className="text-emerald-600 font-semibold text-xs flex items-center justify-end gap-1">
                          <CheckCircle className="w-3.5 h-3.5" /> Conciliado
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PESTAÑA 2: MESA SPLIT-SCREEN (HUÉRFANOS INTERACTIVOS) */}
      {activeTab === 'SPLIT' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LADO IZQUIERDO: BANCO */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col h-[520px]">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                  Cargos Banco Sin Respaldar ({resultado.huerfanos_banco.length})
                </h3>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                  <input
                    type="text"
                    placeholder="Filtrar por glosa o monto..."
                    value={busquedaBanco}
                    onChange={(e) => setBusquedaBanco(e.target.value)}
                    className="text-xs bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-2 py-1 w-48"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
                {resultado.huerfanos_banco
                  .filter(
                    (b) =>
                      b.glosa_original.toLowerCase().includes(busquedaBanco.toLowerCase()) ||
                      String(b.monto_cargo).includes(busquedaBanco)
                  )
                  .map((b) => {
                    const isSelected = selectedBancos.includes(b.id);
                    return (
                      <div
                        key={b.id}
                        onClick={() => {
                          setSelectedBancos((prev) =>
                            isSelected ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                          );
                        }}
                        className={`p-3 cursor-pointer rounded-lg transition-colors flex items-center justify-between ${
                          isSelected ? 'bg-sky-50 border border-sky-300' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded border-slate-300 text-sky-600 pointer-events-none"
                          />
                          <div>
                            <div className="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
                              <span>{b.destinatario_extraido}</span>
                              {b.es_duplicado && (
                                <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] px-1.5 py-0.5 rounded font-bold">
                                  ⚠️ {b.etiqueta_duplicado}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Línea #{b.orden_linea} | {b.fecha_movimiento} | {b.glosa_original}
                            </div>
                          </div>
                        </div>
                        <div className="font-bold text-rose-600 text-right">
                          ${b.saldo_por_conciliar.toLocaleString('es-CL')}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* LADO DERECHO: ERP */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col h-[520px]">
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                  Folios ERP Sin Pago En Banco ({resultado.huerfanos_erp.length})
                </h3>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                  <input
                    type="text"
                    placeholder="Filtrar por proveedor o folio..."
                    value={busquedaErp}
                    onChange={(e) => setBusquedaErp(e.target.value)}
                    className="text-xs bg-slate-50 border border-slate-200 rounded-lg pl-7 pr-2 py-1 w-48"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 text-xs">
                {resultado.huerfanos_erp
                  .filter(
                    (f) =>
                      f.proveedor.toLowerCase().includes(busquedaErp.toLowerCase()) ||
                      String(f.folio_texto || f.numero_folio).toLowerCase().includes(busquedaErp.toLowerCase()) ||
                      String(f.saldo_pendiente).includes(busquedaErp)
                  )
                  .map((f) => {
                    const isSelected = selectedFolios.includes(f.id);
                    return (
                      <div
                        key={f.id}
                        onClick={() => {
                          setSelectedFolios((prev) =>
                            isSelected ? prev.filter((id) => id !== f.id) : [...prev, f.id]
                          );
                        }}
                        className={`p-3 cursor-pointer rounded-lg transition-colors flex items-center justify-between ${
                          isSelected ? 'bg-indigo-50 border border-indigo-300' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded border-slate-300 text-indigo-600 pointer-events-none"
                          />
                          <div>
                            <div className="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
                              <span className="bg-slate-100 px-1 py-0.5 rounded">#{f.folio_texto || f.numero_folio}</span>
                              <span>{f.proveedor}</span>
                              {f.es_duplicado && (
                                <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] px-1.5 py-0.5 rounded font-bold">
                                  ⚠️ {f.etiqueta_duplicado}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">
                              Línea #{f.orden_linea} | {f.fecha_docto} | {f.descripcion}
                            </div>
                          </div>
                        </div>
                        <div className="font-bold text-slate-900 text-right">
                          ${f.saldo_pendiente.toLocaleString('es-CL')}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>

          {/* BARRA INFERIOR FLOTANTE DE ENLACE EN VIVO */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-6 text-xs">
              <div>
                <span className="text-slate-400 block">Seleccionado Banco ({selectedBancos.length}):</span>
                <span className="font-bold text-rose-400 text-sm">
                  ${sumaBancosSeleccionados.toLocaleString('es-CL')}
                </span>
              </div>
              <div className="h-8 w-px bg-slate-700"></div>
              <div>
                <span className="text-slate-400 block">Seleccionado ERP ({selectedFolios.length}):</span>
                <span className="font-bold text-indigo-400 text-sm">
                  ${sumaFoliosSeleccionados.toLocaleString('es-CL')}
                </span>
              </div>
              <div className="h-8 w-px bg-slate-700"></div>
              <div>
                <span className="text-slate-400 block">Diferencia:</span>
                <span
                  className={`font-bold text-sm ${
                    diferenciaSeleccion === 0 && selectedBancos.length > 0
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }`}
                >
                  ${diferenciaSeleccion.toLocaleString('es-CL')}
                </span>
              </div>
            </div>

            <button
              disabled={!puedeEnlazar}
              onClick={handleEnlazarManual}
              className={`px-6 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-2 shadow-md transition-all ${
                puedeEnlazar
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Link className="w-4 h-4" />
              {diferenciaSeleccion === 0
                ? 'Enlazar Partidas Manualmente ($0 Diferencia)'
                : `Enlazar con Ajuste de Diferencia ($${diferenciaSeleccion.toLocaleString('es-CL')})`}
            </button>
          </div>
        </div>
      )}

      {/* PESTAÑA 3: DUPLICADOS DETECTADOS */}
      {activeTab === 'DUPLICADOS' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-amber-700">
              <Copy className="w-5 h-5" />
              <h3 className="font-bold text-base">Control de Movimientos y Facturas Duplicadas (1, 2, 3 o más veces)</h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Ningún registro ha sido eliminado para proteger la integridad contable. Aquí se listan todos los registros que aparecen repetidos en los archivos Excel indicando su número de línea exacta y el orden de repetición.
            </p>
          </div>

          {totalDuplicados === 0 ? (
            <div className="p-8 text-center bg-emerald-50/50 border border-emerald-200 rounded-xl text-emerald-800 text-sm font-medium">
              ✓ No se detectaron registros duplicados en la Cartola Bancaria ni en el archivo de Egresos.
            </div>
          ) : (
            <div className="space-y-6">
              {resultado.duplicados_banco.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-700 mb-2">
                    Duplicados en Cartola Bancaria ({resultado.duplicados_banco.length})
                  </h4>
                  <table className="w-full text-left text-xs text-slate-600 border border-slate-200 rounded-xl overflow-hidden">
                    <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="p-3">Línea Excel</th>
                        <th className="p-3">Repetición</th>
                        <th className="p-3">Fecha</th>
                        <th className="p-3">Glosa / Beneficiario</th>
                        <th className="p-3">N° Documento</th>
                        <th className="p-3">Monto ($)</th>
                        <th className="p-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultado.duplicados_banco.map((b) => (
                        <tr key={b.id} className="hover:bg-amber-50/30">
                          <td className="p-3 font-mono font-bold">#{b.orden_linea}</td>
                          <td className="p-3">
                            <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2 py-0.5 rounded text-[11px]">
                              ⚠️ {b.etiqueta_duplicado}
                            </span>
                          </td>
                          <td className="p-3">{b.fecha_movimiento}</td>
                          <td className="p-3 font-medium text-slate-800">{b.glosa_original}</td>
                          <td className="p-3">{b.numero_documento || 'S/N'}</td>
                          <td className="p-3 font-bold text-rose-600">
                            ${(b.monto_cargo > 0 ? b.monto_cargo : b.monto_abono).toLocaleString('es-CL')}
                          </td>
                          <td className="p-3 font-semibold">{b.estado}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {resultado.duplicados_erp.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-700 mb-2">
                    Duplicados en Egresos ERP ({resultado.duplicados_erp.length})
                  </h4>
                  <table className="w-full text-left text-xs text-slate-600 border border-slate-200 rounded-xl overflow-hidden">
                    <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="p-3">Línea Excel</th>
                        <th className="p-3">Repetición</th>
                        <th className="p-3">Folio</th>
                        <th className="p-3">Fecha Docto</th>
                        <th className="p-3">Proveedor</th>
                        <th className="p-3">Monto ($)</th>
                        <th className="p-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {resultado.duplicados_erp.map((f) => (
                        <tr key={f.id} className="hover:bg-amber-50/30">
                          <td className="p-3 font-mono font-bold">#{f.orden_linea}</td>
                          <td className="p-3">
                            <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2 py-0.5 rounded text-[11px]">
                              ⚠️ {f.etiqueta_duplicado}
                            </span>
                          </td>
                          <td className="p-3 font-bold">#{f.folio_texto || f.numero_folio}</td>
                          <td className="p-3">{f.fecha_docto}</td>
                          <td className="p-3 font-medium text-slate-800">{f.proveedor}</td>
                          <td className="p-3 font-bold text-slate-900">
                            ${f.monto_total_folio.toLocaleString('es-CL')}
                          </td>
                          <td className="p-3 font-semibold">
                            {f.estado === 'EXCEPCION_BANCARIA'
                              ? 'Copia repetida en Excel (Aislada para no duplicar deuda)'
                              : f.estado}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 4: EXCEPCIONES BANCARIAS Y ABONOS */}
      {activeTab === 'EXCEPCIONES' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2 text-slate-700">
            <AlertCircle className="w-5 h-5 text-sky-600" />
            <h3 className="font-bold text-base">Movimientos de Inversión, Comisiones y Abonos (Resguardados)</h3>
          </div>
          <p className="text-xs text-slate-500">
            Aquí se encuentran todos los Depósitos a Plazo (DAPs), comisiones sin factura, cheques devueltos y todos los abonos/ingresos de la cartola, garantizando que el 100% de las líneas del Excel estén presentes y auditables.
          </p>

          <table className="w-full text-left text-xs text-slate-600 mt-4">
            <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase text-[11px]">
              <tr>
                <th className="p-3">Línea Excel</th>
                <th className="p-3">Fecha</th>
                <th className="p-3">Glosa Original</th>
                <th className="p-3">Cargo ($)</th>
                <th className="p-3">Abono ($)</th>
                <th className="p-3">Clasificación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...resultado.excepciones_banco, ...resultado.abonos_banco].map((e) => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono">#{e.orden_linea}</td>
                  <td className="p-3 font-medium">{e.fecha_movimiento}</td>
                  <td className="p-3 max-w-sm">
                    <div>{e.glosa_original}</div>
                    {e.es_duplicado && (
                      <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-1.5 py-0.5 rounded text-[10px]">
                        ⚠️ {e.etiqueta_duplicado}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-semibold text-rose-600">${e.monto_cargo.toLocaleString('es-CL')}</td>
                  <td className="p-3 font-semibold text-emerald-600">${e.monto_abono.toLocaleString('es-CL')}</td>
                  <td className="p-3">
                    <span className="bg-sky-100 text-sky-800 font-semibold px-2 py-0.5 rounded text-[10px]">
                      {e.motivo_excepcion || 'Abono / Ingreso'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
