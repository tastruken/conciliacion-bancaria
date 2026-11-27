import React, { useState } from 'react';
import { 
  UploadCloud, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertTriangle, 
  Download, 
  Sparkles
} from 'lucide-react';
import { procesarArchivoExcel } from '../adapters/excelProcessor.js';
import { agruparCuotasPorFolio } from '../engine/folioAggregator.js';
import { MovimientoBanco, EgresoErpFolio, ValidacionIntegridadCartola } from '../models/schema.js';

interface FileUploaderZoneProps {
  onDataLoaded: (banco: MovimientoBanco[], folios: EgresoErpFolio[]) => void;
}

export const FileUploaderZone: React.FC<FileUploaderZoneProps> = ({ onDataLoaded }) => {
  // Estado Banco
  const [bancoMovimientos, setBancoMovimientos] = useState<MovimientoBanco[] | null>(null);
  const [bancoValidacion, setBancoValidacion] = useState<ValidacionIntegridadCartola | null>(null);
  const [perfilBancoNombre, setPerfilBancoNombre] = useState<string>('');
  const [loadingBanco, setLoadingBanco] = useState(false);

  // Estado ERP
  const [erpFolios, setErpFolios] = useState<EgresoErpFolio[] | null>(null);
  const [perfilErpNombre, setPerfilErpNombre] = useState<string>('');
  const [totalCuotasErp, setTotalCuotasErp] = useState<number>(0);
  const [loadingErp, setLoadingErp] = useState(false);

  // Manejo de archivo Banco
  const handleBancoFile = async (file: File) => {
    try {
      setLoadingBanco(true);
      const res = await procesarArchivoExcel(file, 'CARTOLA_BANCARIA');
      if (res.tipo === 'BANCO' && res.movimientosBanco) {
        setBancoMovimientos(res.movimientosBanco);
        setBancoValidacion(res.validacionSaldos || null);
        setPerfilBancoNombre(res.perfilDetectado.nombre);
      }
    } catch (err: any) {
      alert(`Error al procesar archivo bancario: ${err.message}`);
    } finally {
      setLoadingBanco(false);
    }
  };

  // Manejo de archivo ERP
  const handleErpFile = async (file: File) => {
    try {
      setLoadingErp(true);
      const res = await procesarArchivoExcel(file, 'COMUNIDAD_FELIZ');
      if (res.tipo === 'ERP' && res.cuotasErp) {
        setTotalCuotasErp(res.cuotasErp.length);
        const foliosAgrupados = agruparCuotasPorFolio(res.cuotasErp);
        setErpFolios(foliosAgrupados);
        setPerfilErpNombre(res.perfilDetectado.nombre);
      }
    } catch (err: any) {
      alert(`Error al procesar archivo de egresos: ${err.message}`);
    } finally {
      setLoadingErp(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const ambosCargados = bancoMovimientos && erpFolios;

  return (
    <div className="space-y-6">
      {/* Banner Informativo */}
      <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white rounded-2xl p-6 shadow-lg">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/30 mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Traductor SheetJS Configurado
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Carga de Cartola Bancaria y Egresos Comunidad Feliz</h1>
          <p className="text-sky-100 text-sm mt-1">
            Sube tu archivo de Cartola Bancaria y el reporte de Egresos de Comunidad Feliz. El motor reconoce directamente tus encabezados oficiales, agrupa cuotas por Folio y ejecuta el cruce en cascada.
          </p>
        </div>
      </div>

      {/* Grid de 2 Zonas de Carga */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* ZONA 1: CARTOLA BANCARIA */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center font-bold text-sm">
                  1
                </div>
                <h2 className="font-semibold text-slate-800">Cartola Bancaria</h2>
              </div>

              <span className="text-[11px] bg-sky-50 text-sky-700 border border-sky-200 rounded-lg px-2.5 py-1 font-semibold">
                Formato Oficial Cartola
              </span>
            </div>

            {/* Vista previa de columnas requeridas */}
            <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                Columnas configuradas:
              </span>
              <div className="flex flex-wrap gap-1 text-[11px] font-mono text-slate-700">
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-semibold text-sky-700">MONTO</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">DESCRIPCIÓN MOVIMIENTO</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">FECHA</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">N° DOCUMENTO</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">SUCURSAL</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-semibold text-sky-700">CARGO/ABONO</span>
              </div>
            </div>

            {/* Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files[0]) handleBancoFile(e.dataTransfer.files[0]);
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-all ${
                bancoMovimientos 
                  ? 'border-emerald-400 bg-emerald-50/40' 
                  : 'border-slate-300 hover:border-sky-500 bg-slate-50/60'
              }`}
            >
              <input
                type="file"
                id="fileBanco"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => e.target.files?.[0] && handleBancoFile(e.target.files[0])}
                className="hidden"
              />
              <label htmlFor="fileBanco" className="cursor-pointer flex flex-col items-center">
                {bancoMovimientos ? (
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mb-2" />
                ) : (
                  <UploadCloud className="w-10 h-10 text-slate-400 mb-2 group-hover:text-sky-600" />
                )}
                <span className="text-sm font-semibold text-slate-700">
                  {loadingBanco ? 'Analizando cartola...' : bancoMovimientos ? 'Cartola Cargada con Éxito' : 'Arrastra tu Cartola Bancaria o haz clic'}
                </span>
                <span className="text-xs text-slate-400 mt-1">Detecta automáticamente la fila de encabezados</span>
              </label>
            </div>

            {/* Pre-diagnóstico Banco */}
            {bancoMovimientos && bancoValidacion && (
              <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between items-center text-slate-700">
                  <span>Formato:</span>
                  <span className="font-semibold text-sky-700">{perfilBancoNombre}</span>
                </div>
                <div className="flex justify-between items-center text-slate-700">
                  <span>Total Filas Leídas (0% pérdida):</span>
                  <span className="font-semibold">{bancoValidacion.totalMovimientos} líneas ({bancoValidacion.cantidadCargos} cargos / {bancoValidacion.cantidadAbonos} abonos)</span>
                </div>
                <div className="flex justify-between items-center text-slate-700">
                  <span>Total Cargos ($):</span>
                  <span className="font-semibold text-rose-600">${bancoValidacion.totalCargos.toLocaleString('es-CL')}</span>
                </div>
                {bancoValidacion.totalAbonos > 0 && (
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Total Abonos ($):</span>
                    <span className="font-semibold text-emerald-600">${bancoValidacion.totalAbonos.toLocaleString('es-CL')}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-slate-700">
                  <span>Control de Duplicados:</span>
                  {bancoValidacion.cantidadDuplicados === 0 ? (
                    <span className="font-semibold text-emerald-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 0 duplicados
                    </span>
                  ) : (
                    <span className="font-semibold text-amber-600 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> {bancoValidacion.cantidadDuplicados} marcados como duplicados
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Descarga Plantilla */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Plantilla con este formato:</span>
            <a
              href="/templates/plantilla_banco_estandar.xlsx"
              download
              className="inline-flex items-center gap-1 font-semibold text-sky-600 hover:text-sky-700"
            >
              <Download className="w-3.5 h-3.5" /> Descargar Plantilla Cartola (.xlsx)
            </a>
          </div>
        </div>

        {/* ZONA 2: EGRESOS DEL SISTEMA (COMUNIDAD FELIZ) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm">
                  2
                </div>
                <h2 className="font-semibold text-slate-800">Egresos Comunidad Feliz</h2>
              </div>

              <span className="text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg px-2.5 py-1 font-semibold">
                Formato Oficial Egresos
              </span>
            </div>

            {/* Vista previa de columnas requeridas */}
            <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                Columnas configuradas:
              </span>
              <div className="flex flex-wrap gap-1 text-[11px] font-mono text-slate-700">
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">Categoría</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-semibold text-indigo-700">Folio</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">Mes</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-semibold text-indigo-700">Monto</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">Descripción</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">Proveedor</span>
                <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">Con cargo a</span>
              </div>
            </div>

            {/* Drop Zone */}
            <div
              onDragOver={handleDragOver}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files[0]) handleErpFile(e.dataTransfer.files[0]);
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-all ${
                erpFolios 
                  ? 'border-emerald-400 bg-emerald-50/40' 
                  : 'border-slate-300 hover:border-indigo-500 bg-slate-50/60'
              }`}
            >
              <input
                type="file"
                id="fileErp"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => e.target.files?.[0] && handleErpFile(e.target.files[0])}
                className="hidden"
              />
              <label htmlFor="fileErp" className="cursor-pointer flex flex-col items-center">
                {erpFolios ? (
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mb-2" />
                ) : (
                  <FileSpreadsheet className="w-10 h-10 text-slate-400 mb-2 group-hover:text-indigo-600" />
                )}
                <span className="text-sm font-semibold text-slate-700">
                  {loadingErp ? 'Agrupando cuotas y folios...' : erpFolios ? 'Egresos Cargados y Consolidados' : 'Arrastra tu Reporte de Egresos o haz clic'}
                </span>
                <span className="text-xs text-slate-400 mt-1">Agrupa automáticamente cuotas prorrateadas por Folio</span>
              </label>
            </div>

            {/* Pre-diagnóstico ERP */}
            {erpFolios && (() => {
              const foliosUnicos = erpFolios.filter((f) => !f.es_duplicado || f.indice_duplicado === 1);
              const copiasRepetidas = erpFolios.filter((f) => f.es_duplicado && (f.indice_duplicado || 1) > 1);
              const docsConCopias = erpFolios.filter((f) => f.es_duplicado && f.indice_duplicado === 1);
              const montoUnicos = foliosUnicos.reduce((s, f) => s + f.monto_total_folio, 0);
              return (
                <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Formato:</span>
                    <span className="font-semibold text-indigo-700">{perfilErpNombre}</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Filas Crudas Leídas (0% pérdida):</span>
                    <span className="font-semibold">{totalCuotasErp} registros</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Documentos Únicos Reales:</span>
                    <span className="font-semibold text-emerald-600">{foliosUnicos.length} folios únicos</span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Monto Total Egresos (Únicos):</span>
                    <span className="font-semibold text-slate-900">
                      ${montoUnicos.toLocaleString('es-CL')}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-slate-700">
                    <span>Control de Duplicados:</span>
                    {copiasRepetidas.length === 0 ? (
                      <span className="font-semibold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> 0 duplicados
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-600 flex items-center gap-1 text-right">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {copiasRepetidas.length} copias repetidas ({docsConCopias.length} docs aparecen 2 o 3 veces)
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Descarga Plantilla */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Plantilla con este formato:</span>
            <a
              href="/templates/plantilla_egresos_estandar.xlsx"
              download
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <Download className="w-3.5 h-3.5" /> Descargar Plantilla Egresos (.xlsx)
            </a>
          </div>
        </div>
      </div>

      {/* Botón de Inicio de Conciliación */}
      <div className="flex justify-end pt-2">
        <button
          disabled={!ambosCargados}
          onClick={() => ambosCargados && onDataLoaded(bancoMovimientos!, erpFolios!)}
          className={`px-8 py-3.5 rounded-xl font-semibold text-sm shadow-md transition-all flex items-center gap-2 ${
            ambosCargados
              ? 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white cursor-pointer hover:shadow-indigo-500/25'
              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          Ejecutar Conciliación Automática en Cascada
        </button>
      </div>
    </div>
  );
};
