import React from 'react';
import { 
  FileSpreadsheet, 
  TrendingUp, 
  TrendingDown, 
  CheckCircle2, 
  AlertTriangle, 
  Calendar,
  Layers,
  ArrowDownToLine
} from 'lucide-react';
import { ResultadoPipelineConciliacion } from '../models/schema.js';
import { exportarReporteAuditoria } from '../adapters/excelExporter.js';

interface AuditSummaryViewProps {
  resultado: ResultadoPipelineConciliacion;
}

export const AuditSummaryView: React.FC<AuditSummaryViewProps> = ({ resultado }) => {
  const totalCargosBanco = resultado.resumen_mensual.reduce((s, r) => s + r.total_cargos_banco, 0);
  const totalEgresosErp = resultado.resumen_mensual.reduce((s, r) => s + r.total_egresos_erp, 0);
  const totalConciliado = resultado.resumen_mensual.reduce((s, r) => s + r.total_conciliado, 0);
  const totalHuerfanosBanco = resultado.huerfanos_banco.reduce((s, b) => s + b.saldo_por_conciliar, 0);
  const totalHuerfanosErp = resultado.huerfanos_erp.reduce((s, f) => s + f.saldo_pendiente, 0);

  const porcentajeConciliado = totalCargosBanco > 0 
    ? Math.round((totalConciliado / totalCargosBanco) * 100) 
    : 0;
  const foliosUnicos = resultado.folios_erp.filter((f) => !f.es_duplicado || f.indice_duplicado === 1);
  const foliosConciliados = resultado.folios_erp.filter((f) => f.estado === 'CONCILIADO');
  const porcentajeErpConciliado = foliosUnicos.length > 0
    ? Math.round((foliosConciliados.length / foliosUnicos.length) * 100)
    : 0;

  return (
    <div className="space-y-6">
      {/* Header y Botón Exportador */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-sky-600">
            Auditoría de Cierre Contable
          </span>
          <h2 className="text-xl font-bold text-slate-800">Resumen y Cuadratura Mensual</h2>
          <p className="text-xs text-slate-500 mt-1">
            Consolidado de cargos bancarios vs egresos del sistema para presentación al Comité de Administración.
          </p>
        </div>

        <button
          onClick={() => exportarReporteAuditoria(resultado)}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-5 py-3 rounded-xl shadow-md transition-all cursor-pointer hover:shadow-emerald-600/20"
        >
          <ArrowDownToLine className="w-4 h-4" />
          Exportar Reporte de Auditoría (.xlsx Multi-Hoja)
        </button>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Total Conciliado</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            ${totalConciliado.toLocaleString('es-CL')}
          </div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">
            {porcentajeErpConciliado}% de Egresos ERP conciliados ({foliosConciliados.length}/{foliosUnicos.length}) • {porcentajeConciliado}% sobre Cartola
          </div>
        </div>

        {/* KPI 2 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Cargos Banco Sin Respaldo</span>
            <TrendingDown className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-bold text-rose-600 mt-2">
            ${totalHuerfanosBanco.toLocaleString('es-CL')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {resultado.huerfanos_banco.length} transacciones por justificar
          </div>
        </div>

        {/* KPI 3 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Egresos ERP Sin Pago</span>
            <Layers className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-2">
            ${totalHuerfanosErp.toLocaleString('es-CL')}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {resultado.huerfanos_erp.length} folios no encontrados en banco
          </div>
        </div>

        {/* KPI 4 */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Excepciones & Inversiones</span>
            <Calendar className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-sky-700 mt-2">
            {resultado.excepciones_banco.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            DAPs, comisiones y reversos
          </div>
        </div>
      </div>

      {/* TABLA COMPARATIVA MENSUAL */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">Cuadratura Mes a Mes (Chile 2026)</h3>
          <span className="text-xs text-slate-400">Replicando y auditando la pestaña RESUMEN</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Mes</th>
                <th className="p-3.5">Cargos Banco</th>
                <th className="p-3.5">Egresos ERP</th>
                <th className="p-3.5">Total Conciliado</th>
                <th className="p-3.5">Diferencia Neta</th>
                <th className="p-3.5">Huérfanos Banco</th>
                <th className="p-3.5">Huérfanos ERP</th>
                <th className="p-3.5 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {resultado.resumen_mensual.map((r) => (
                <tr key={r.mes} className="hover:bg-slate-50 transition-colors">
                  <td className="p-3.5 font-bold text-slate-900 whitespace-nowrap">{r.mes}</td>
                  <td className="p-3.5 text-slate-800">${r.total_cargos_banco.toLocaleString('es-CL')}</td>
                  <td className="p-3.5 text-slate-800">${r.total_egresos_erp.toLocaleString('es-CL')}</td>
                  <td className="p-3.5 font-semibold text-emerald-600">
                    ${r.total_conciliado.toLocaleString('es-CL')}
                  </td>
                  <td className={`p-3.5 font-bold ${r.diferencia_neta === 0 ? 'text-slate-400' : 'text-rose-600'}`}>
                    ${r.diferencia_neta.toLocaleString('es-CL')}
                  </td>
                  <td className="p-3.5 text-rose-500 font-medium">
                    ${r.partidas_huerfanas_banco_monto.toLocaleString('es-CL')}
                  </td>
                  <td className="p-3.5 text-indigo-600 font-medium">
                    ${r.partidas_huerfanas_erp_monto.toLocaleString('es-CL')}
                  </td>
                  <td className="p-3.5 text-center">
                    {r.cuadra_perfecto ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" /> CUADRA
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" /> REVISAR
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

