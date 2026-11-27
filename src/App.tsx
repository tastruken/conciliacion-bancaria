import React, { useState } from 'react';
import {
  Building2,
  Sparkles,
  UploadCloud,
  ArrowRightLeft,
  BarChart3,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { FileUploaderZone } from './ui/FileUploaderZone.js';
import { SplitScreenTable } from './ui/SplitScreenTable.js';
import { AuditSummaryView } from './ui/AuditSummaryView.js';
import { ejecutarPipelineCompleto } from './engine/cascadeEngine.js';
import { generarDatosDemoComunidad } from './engine/demoData.js';
import { procesarArchivoExcel } from './adapters/excelProcessor.js';
import { agruparCuotasPorFolio } from './engine/folioAggregator.js';
import {
  MovimientoBanco,
  EgresoErpFolio,
  ResultadoPipelineConciliacion
} from './models/schema.js';

export function App() {
  const [pasoActual, setPasoActual] = useState<'CARGA' | 'MESA' | 'AUDITORIA'>('CARGA');
  const [resultado, setResultado] = useState<ResultadoPipelineConciliacion | null>(null);
  const [cargandoReal, setCargandoReal] = useState(false);

  // Ejecuta la conciliación con archivos reales subidos
  const handleDataLoaded = (banco: MovimientoBanco[], folios: EgresoErpFolio[]) => {
    const res = ejecutarPipelineCompleto(banco, folios);
    setResultado(res);
    setPasoActual('MESA');
  };

  // Carga directa en 1 clic de los archivos Excel reales de Piedras Negras 2025 (V2 o V1)
  const handleCargarPiedrasNegras = async (version: 'v2' | 'v1') => {
    try {
      setCargandoReal(true);
      const [respCartola, respEgresos] = await Promise.all([
        fetch(`/datos-reales/Cartola_${version}.xlsx`),
        fetch(`/datos-reales/Egresos_${version}.xlsx`)
      ]);
      const [bufCartola, bufEgresos] = await Promise.all([
        respCartola.arrayBuffer(),
        respEgresos.arrayBuffer()
      ]);
      const resBanco = await procesarArchivoExcel(bufCartola, 'CARTOLA_BANCARIA');
      const resErp = await procesarArchivoExcel(bufEgresos, 'COMUNIDAD_FELIZ');
      const folios = agruparCuotasPorFolio(resErp.cuotasErp || []);
      const res = ejecutarPipelineCompleto(resBanco.movimientosBanco || [], folios);
      setResultado(res);
      setPasoActual('MESA');
    } catch (err) {
      console.error('Error cargando archivos reales Piedras Negras:', err);
    } finally {
      setCargandoReal(false);
    }
  };

  // Carga inmediata de datos demo del caso Comunidad 2026
  const handleCargarDemo = () => {
    const { bancos, folios } = generarDatosDemoComunidad();
    const res = ejecutarPipelineCompleto(bancos, folios);
    setResultado(res);
    setPasoActual('MESA');
  };

  const handleReiniciar = () => {
    setResultado(null);
    setPasoActual('CARGA');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* BARRA DE NAVEGACIÓN SUPERIOR */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 tracking-tight text-base flex items-center gap-1.5">
                Conciliación Bancaria Condominios
                <span className="text-[10px] font-semibold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full">
                  Chile 2026
                </span>
              </span>
              <p className="text-[11px] text-slate-400">Banco de Chile / Santander ↔ Comunidad Feliz / Edifito</p>
            </div>
          </div>

          {/* Stepper de Fases */}
          <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold text-slate-600">
            <button
              onClick={() => setPasoActual('CARGA')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${pasoActual === 'CARGA' ? 'bg-white text-slate-900 shadow-sm' : 'hover:text-slate-900'
                }`}
            >
              <UploadCloud className="w-3.5 h-3.5" /> 1. Ingestión
            </button>
            <button
              disabled={!resultado}
              onClick={() => resultado && setPasoActual('MESA')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${!resultado ? 'opacity-40 cursor-not-allowed' : pasoActual === 'MESA' ? 'bg-white text-slate-900 shadow-sm' : 'hover:text-slate-900'
                }`}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" /> 2. Mesa Split-Screen
            </button>
            <button
              disabled={!resultado}
              onClick={() => resultado && setPasoActual('AUDITORIA')}
              className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${!resultado ? 'opacity-40 cursor-not-allowed' : pasoActual === 'AUDITORIA' ? 'bg-white text-slate-900 shadow-sm' : 'hover:text-slate-900'
                }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 3. Auditoría & Cierre
            </button>
          </div>

          {/* Acciones Rápidas */}
          <div className="flex items-center gap-2">
            {!resultado ? (
              <>
                <button
                  disabled={cargandoReal}
                  onClick={() => handleCargarPiedrasNegras('v2')}
                  className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {cargandoReal ? 'Cargando Excel...' : 'Probar Excel Real: Piedras Negras V2'}
                </button>
                <button
                  onClick={handleCargarDemo}
                  className="text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Demo
                </button>
              </>
            ) : (
              <button
                onClick={handleReiniciar}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 px-3 py-2 rounded-xl transition-colors flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Cargar Otros Archivos
              </button>
            )}
          </div>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full">
        {pasoActual === 'CARGA' && (
          <FileUploaderZone onDataLoaded={handleDataLoaded} />
        )}

        {pasoActual === 'MESA' && resultado && (
          <SplitScreenTable
            resultado={resultado}
            onActualizarMatches={(nuevoRes) => setResultado(nuevoRes)}
          />
        )}

        {pasoActual === 'AUDITORIA' && resultado && (
          <AuditSummaryView resultado={resultado} />
        )}
      </main>

      {/* FOOTER */}
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-400">
        Conciliador Bancario para Condominios & Edificios en Chile • Motor SheetJS Multi-Origen
      </footer>
    </div>
  );
}

export default App;

