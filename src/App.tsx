import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Landmark,
  RefreshCw,
  Table2,
  Upload,
} from 'lucide-react';
import { AuditDashboard } from './components/AuditDashboard';
import { ConsolidatedView } from './components/ConsolidatedView';
import { FondoReservaReport } from './components/FondoReservaReport';
import { ManualWorkbench } from './components/ManualWorkbench';
import { UploadEtlPanel } from './components/UploadEtlPanel';
import {
  applyManualMatch,
  runReconciliation,
  unmatchByMatchId,
} from './engine/matcher';
import {
  BankColumnMapping,
  CfColumnMapping,
  DEFAULT_MATCHING_CONFIG,
  FundClassification,
  MatchingConfig,
  RawSheetData,
  ReconciliationResult,
} from './types/reconciliation';
import { downloadDemoExcel, generateDemoRawSheets } from './utils/demoGenerator';
import { exportFondoReservaOnly, exportFullAuditWorkbook } from './utils/excelExporter';
import {
  autoDetectBankMapping,
  autoDetectCfMapping,
  extractBankCharges,
  extractCfExpenses,
  inferAuditYearFromSheets,
  parseExcelFiles,
} from './utils/excelParser';

type AppTab = 'ingesta' | 'dashboard' | 'consolidado' | 'excepciones' | 'fondo_reserva';

const EMPTY_BANK_MAPPING: BankColumnMapping = {
  fecha: '',
  cargo: '',
  abono: '',
  saldo: '',
  glosa: '',
  numeroCartola: '',
  tipoMovimiento: '',
  signedAmountMode: false,
};

const EMPTY_CF_MAPPING: CfColumnMapping = {
  fechaGiro: '',
  mes: '',
  monto: '',
  concepto: '',
  tipo: '',
  categoria: '',
  estado: '',
  proveedor: '',
  folio: '',
};

export function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('ingesta');
  const [consolidadoMonth, setConsolidadoMonth] = useState<number>(0);

  // ETL Raw Data
  const [bankSheets, setBankSheets] = useState<RawSheetData[]>([]);
  const [cfSheets, setCfSheets] = useState<RawSheetData[]>([]);
  const [bankMapping, setBankMapping] = useState<BankColumnMapping>(EMPTY_BANK_MAPPING);
  const [cfMapping, setCfMapping] = useState<CfColumnMapping>(EMPTY_CF_MAPPING);
  const [auditYearOverride, setAuditYearOverride] = useState<number | null>(null);
  const [customFundOverrides, setCustomFundOverrides] = useState<
    Record<string, FundClassification>
  >({});

  // Matching Engine Config & Output
  const [config, setConfig] = useState<MatchingConfig>(DEFAULT_MATCHING_CONFIG);
  const [result, setResult] = useState<ReconciliationResult | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fix A: Automatically infer audit year from uploaded sheets (preferring CF full dates & metadata)
  const inferredYear = useMemo(
    () => inferAuditYearFromSheets(bankSheets, cfSheets),
    [bankSheets, cfSheets]
  );
  const effectiveAuditYear = auditYearOverride ?? inferredYear;

  // Live ETL extraction based on current uploaded sheets, toggled tabs, year & column mapping
  const extractedBank = useMemo(() => {
    if (bankSheets.length === 0 || !bankMapping.cargo) return null;
    return extractBankCharges(bankSheets, bankMapping, effectiveAuditYear);
  }, [bankSheets, bankMapping, effectiveAuditYear]);

  const extractedCf = useMemo(() => {
    if (cfSheets.length === 0 || !cfMapping.monto) return null;
    return extractCfExpenses(cfSheets, cfMapping, effectiveAuditYear, customFundOverrides);
  }, [cfSheets, cfMapping, effectiveAuditYear, customFundOverrides]);

  const handleUploadBank = async (files: File[]) => {
    setIsLoadingFiles(true);
    setErrorMsg(null);
    try {
      const parsed = await parseExcelFiles(files, 'bank');
      if (parsed.length === 0) {
        setErrorMsg('No se encontraron hojas con datos válidos en las Cartolas Bancarias.');
        return;
      }
      const combined = [...bankSheets, ...parsed];
      setBankSheets(combined);
      setBankMapping(autoDetectBankMapping(combined));
      setResult(null);
    } catch (err) {
      setErrorMsg(
        `No se pudo leer el archivo de Cartola Bancaria: ${
          err instanceof Error ? err.message : 'formato inválido'
        }`
      );
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleUploadCf = async (files: File[]) => {
    setIsLoadingFiles(true);
    setErrorMsg(null);
    try {
      const parsed = await parseExcelFiles(files, 'cf');
      if (parsed.length === 0) {
        setErrorMsg('No se encontraron hojas con datos válidos en el archivo de ComunidadFeliz.');
        return;
      }
      const combined = [...cfSheets, ...parsed];
      setCfSheets(combined);
      setCfMapping(autoDetectCfMapping(combined));
      setResult(null);
    } catch (err) {
      setErrorMsg(
        `No se pudo leer el archivo de ComunidadFeliz: ${
          err instanceof Error ? err.message : 'formato inválido'
        }`
      );
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const handleToggleBankSheet = (sheetId: string) => {
    setBankSheets((prev) =>
      prev.map((s) => (s.id === sheetId ? { ...s, included: !s.included } : s))
    );
    setResult(null);
  };

  const handleToggleCfSheet = (sheetId: string) => {
    setCfSheets((prev) =>
      prev.map((s) => (s.id === sheetId ? { ...s, included: !s.included } : s))
    );
    setResult(null);
  };

  const handleRunReconciliation = () => {
    if (!extractedBank || !extractedCf) return;
    const res = runReconciliation(extractedBank.cargos, extractedCf.egresos, config);
    setResult(res);
    setActiveTab('dashboard');
  };

  const handleCycleFundOverride = (label: string, current: FundClassification) => {
    const order: FundClassification[] = [
      'Fondo de Reserva',
      'Otros Fondos / Terceros',
      'Gasto Operacional',
    ];
    const next = order[(order.indexOf(current) + 1) % order.length];
    setCustomFundOverrides((prev) => ({ ...prev, [label]: next }));
    setResult(null);
  };

  const handleLoadDemo = () => {
    setErrorMsg(null);
    setAuditYearOverride(null);
    setCustomFundOverrides({});
    const demo = generateDemoRawSheets();
    setBankSheets(demo.bankSheets);
    setCfSheets(demo.cfSheets);
    setBankMapping(demo.bankMapping);
    setCfMapping(demo.cfMapping);

    const bankOut = extractBankCharges(demo.bankSheets, demo.bankMapping, 2026);
    const cfOut = extractCfExpenses(demo.cfSheets, demo.cfMapping, 2026);
    const res = runReconciliation(bankOut.cargos, cfOut.egresos, config);
    setResult(res);
    setActiveTab('dashboard');
  };

  const handleManualMatch = (cargoIds: string[], egresoIds: string[], note: string) => {
    if (!result) return;
    setResult((prev) => (prev ? applyManualMatch(prev, cargoIds, egresoIds, note) : prev));
  };

  const handleUnmatch = (matchId: string) => {
    if (!result) return;
    setResult((prev) => (prev ? unmatchByMatchId(prev, matchId) : prev));
  };

  const handleNavigateFromDashboard = (
    tab: 'consolidado' | 'excepciones' | 'fondo_reserva',
    month?: number
  ) => {
    if (tab === 'consolidado') {
      setConsolidadoMonth(month ?? 0);
    }
    setActiveTab(tab);
  };

  const navItems: {
    id: AppTab;
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
    badge?: string | number;
    badgeTone?: 'rose' | 'indigo' | 'emerald';
  }[] = [
    {
      id: 'ingesta',
      label: '1. Carga y ETL',
      icon: <Upload className="h-4 w-4" />,
    },
    {
      id: 'dashboard',
      label: '2. Dashboard Auditoría',
      icon: <BarChart3 className="h-4 w-4" />,
      disabled: !result,
      badge: result ? `${result.summary.cuadraturaCountPct.toFixed(0)}%` : undefined,
      badgeTone: 'emerald',
    },
    {
      id: 'consolidado',
      label: '3. Consolidado & Pareo',
      icon: <Table2 className="h-4 w-4" />,
      disabled: !result,
    },
    {
      id: 'excepciones',
      label: '4. Excepciones & Manual',
      icon: <AlertTriangle className="h-4 w-4" />,
      disabled: !result,
      badge:
        result && result.summary.cargosHuerfanosCount > 0
          ? result.summary.cargosHuerfanosCount
          : undefined,
      badgeTone: 'rose',
    },
    {
      id: 'fondo_reserva',
      label: '5. Fondo de Reserva',
      icon: <Landmark className="h-4 w-4" />,
      disabled: !result,
      badge: result ? result.summary.fondoReservaConciliadoCount : undefined,
      badgeTone: 'indigo',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col">
      {/* Top Executive Header — Fiel a auditorcondominio.cl (Barra superior Magenta #B80068 + Navbar Blanco Puro + Acentos Navy #0A1128) */}
      <header className="sticky top-0 z-30 shadow-sm">
        {/* Top Institutional Ribbon */}
        <div className="bg-[#B80068] text-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex h-8 items-center justify-between text-[11px] font-medium">
            <div className="flex items-center gap-3 truncate">
              <span className="font-bold tracking-wide">AUDITOR CONDOMINIO</span>
              <span className="opacity-50">|</span>
              <span className="hidden sm:inline opacity-95">
                Auditoría Contable · Conciliación Bancaria ComunidadFeliz
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0 opacity-95">
              <span className="hidden md:inline">Especialistas Ley 21.442</span>
              <span className="hidden md:inline opacity-50">•</span>
              <span>Procesamiento 100% Local</span>
            </div>
          </div>
        </div>

        {/* Main White Navbar */}
        <div className="bg-white border-b border-[#C0C0C0]/70">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex h-16 items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {/* Geometric AC Logo Emblem matching auditorcondominio.cl */}
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A1128] text-white font-black text-sm tracking-tight shadow-sm border border-[#0A1128]">
                  AC
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-base font-extrabold tracking-tight text-[#0A1128]">
                      Auditor <span className="text-[#B80068]">Condominio</span>
                    </h1>
                    <span className="hidden md:inline-flex rounded-full bg-[#F4F6F9] border border-[#C0C0C0]/80 px-2.5 py-0.5 text-[10px] font-bold text-[#0A1128]">
                      Auditoría con Autoridad
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Cuadratura 100% Cargos Bancarios vs Egresos · Match 1:1, 1:N & N:1
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {result && (
                  <>
                    <button
                      type="button"
                      onClick={handleRunReconciliation}
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#C0C0C0] bg-white px-4 py-2 text-xs font-semibold text-[#0A1128] transition hover:border-[#0A1128] hover:bg-[#F4F6F9]"
                      title="Re-ejecutar motor automático con parámetros actuales"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-conciliar
                    </button>
                    <button
                      type="button"
                      onClick={() => exportFullAuditWorkbook(result)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#B80068] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#990056]"
                    >
                      <Download className="h-4 w-4" />
                      Exportar Auditoría (.xlsx)
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Navigation Tabs — Active tab in Magenta #B80068 with underline (exact auditorcondominio.cl navbar style) */}
          <div className="border-t border-slate-100 bg-white">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <nav className="-mb-px flex gap-1 overflow-x-auto pb-0" aria-label="Secciones">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={item.disabled}
                      onClick={() => {
                        if (item.id === 'consolidado') setConsolidadoMonth(0);
                        setActiveTab(item.id);
                      }}
                      className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold transition ${
                        isActive
                          ? 'border-[#B80068] text-[#B80068]'
                          : item.disabled
                          ? 'cursor-not-allowed border-transparent text-slate-300'
                          : 'border-transparent text-[#0A1128]/75 hover:border-[#C0C0C0] hover:text-[#0A1128]'
                      }`}
                    >
                      {item.icon}
                      {item.label}
                      {item.badge !== undefined && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            item.badgeTone === 'rose'
                              ? 'bg-rose-600 text-white'
                              : item.badgeTone === 'emerald'
                              ? 'bg-[#0A1128] text-white'
                              : 'bg-[#B80068] text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === 'ingesta' && (
          <UploadEtlPanel
            bankSheets={bankSheets}
            cfSheets={cfSheets}
            bankMapping={bankMapping}
            cfMapping={cfMapping}
            bankStats={extractedBank?.stats ?? null}
            cfStats={extractedCf?.stats ?? null}
            inferredYear={inferredYear}
            auditYearOverride={auditYearOverride}
            config={config}
            isLoadingFiles={isLoadingFiles}
            errorMsg={errorMsg}
            onUploadBank={handleUploadBank}
            onUploadCf={handleUploadCf}
            onToggleBankSheet={handleToggleBankSheet}
            onToggleCfSheet={handleToggleCfSheet}
            onClearBank={() => {
              setBankSheets([]);
              setBankMapping(EMPTY_BANK_MAPPING);
              setResult(null);
            }}
            onClearCf={() => {
              setCfSheets([]);
              setCfMapping(EMPTY_CF_MAPPING);
              setCustomFundOverrides({});
              setResult(null);
            }}
            onCycleFundClassification={handleCycleFundOverride}
            onChangeBankMapping={(next) => {
              setBankMapping(next);
              setResult(null);
            }}
            onChangeCfMapping={(next) => {
              setCfMapping(next);
              setResult(null);
            }}
            onChangeAuditYear={(year) => {
              setAuditYearOverride(year);
              setResult(null);
            }}
            onChangeConfig={setConfig}
            onLoadDemo={handleLoadDemo}
            onDownloadDemo={downloadDemoExcel}
            onRunReconciliation={handleRunReconciliation}
          />
        )}

        {activeTab === 'dashboard' && result && (
          <AuditDashboard
            result={result}
            onNavigateTab={handleNavigateFromDashboard}
          />
        )}

        {activeTab === 'consolidado' && result && (
          <ConsolidatedView
            result={result}
            initialMonth={consolidadoMonth}
            onUnmatch={handleUnmatch}
          />
        )}

        {activeTab === 'excepciones' && result && (
          <ManualWorkbench
            result={result}
            onManualMatch={handleManualMatch}
          />
        )}

        {activeTab === 'fondo_reserva' && result && (
          <FondoReservaReport
            result={result}
            onExportFondoReserva={() => exportFondoReservaOnly(result)}
          />
        )}
      </main>

      <footer className="border-t border-[#C0C0C0]/70 bg-[#0A1128] py-3.5 text-center text-[11px] text-[#C0C0C0]">
        <span className="font-bold text-white">Auditor <span className="text-[#ff2d92]">Condominio</span></span> · Identidad Senior: Auditoría con Autoridad · Procesamiento 100% local y privado
      </footer>
    </div>
  );
}

export default App;
