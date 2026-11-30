import * as XLSX from 'xlsx';
import {
  BankColumnMapping,
  CfColumnMapping,
  MONTH_NAMES,
  RawSheetData,
} from '../types/reconciliation';

interface DemoBankRow {
  Fecha: string;
  'N° Cartola': string;
  Glosa: string;
  Cargos: number | '';
  Abonos: number | '';
  Saldo: number;
}

interface DemoCfRow {
  'ID Egreso': string;
  'Fecha Giro': string;
  Proveedor: string;
  Concepto: string;
  Tipo: 'Gasto Operacional' | 'Fondo de Reserva';
  Estado: 'Pagado' | 'Anulado';
  'N° Documento': string;
  Monto: number;
}

interface MonthlyDemoData {
  month: number;
  monthName: string;
  cartolaNumber: string;
  bankRows: DemoBankRow[];
  cfRows: DemoCfRow[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function makeDateCl(month: number, day: number, year = 2026): string {
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

/**
 * Generates a realistic 12-month Chilean condominium dataset (Enero - Diciembre 2026)
 * exercising ALL rules + real-world Chilean banking edge cases:
 * - Abonos & Saldos discarded automatically
 * - Level 1 (1:1): $6.000.000 Juan Eduardo Beltrán + fuzzy tie-break ($450.000)
 * - Level 2 (1:N Subset Sum): $20.000.000 on 20/01/2026 = 5 same-day egresos
 * - Level 2 Reverse (N:1 TEF cap split): $11.500.000 CF egreso in Octubre paid via 2 TEFs ($6.500.000 + $5.000.000)
 * - ComunidadFeliz Anulado egreso in Abril (automatically excluded!)
 * - Fondo de Reserva items paid via bank vs Gasto Operacional (including "Estanque de reserva" operational item!)
 * - Orphan Bank Charges & Pending CF Egresos
 */
function build12MonthDemoDataset(): MonthlyDemoData[] {
  const year = 2026;
  const dataset: MonthlyDemoData[] = [];
  let runningSaldo = 48_500_000;
  let cfSeq = 1001;

  for (let m = 1; m <= 12; m++) {
    const monthName = MONTH_NAMES[m - 1];
    const cartolaNumber = `CART-2026-${pad2(m)}`;
    const bankRows: DemoBankRow[] = [];
    const cfRows: DemoCfRow[] = [];

    const addAbono = (day: number, glosa: string, monto: number) => {
      runningSaldo += monto;
      bankRows.push({
        Fecha: makeDateCl(m, day, year),
        'N° Cartola': cartolaNumber,
        Glosa: glosa,
        Cargos: '',
        Abonos: monto,
        Saldo: runningSaldo,
      });
    };

    const addCargo = (day: number, glosa: string, monto: number) => {
      runningSaldo -= monto;
      bankRows.push({
        Fecha: makeDateCl(m, day, year),
        'N° Cartola': cartolaNumber,
        Glosa: glosa,
        Cargos: monto,
        Abonos: '',
        Saldo: runningSaldo,
      });
    };

    const addCf = (
      day: number,
      proveedor: string,
      concepto: string,
      tipo: 'Gasto Operacional' | 'Fondo de Reserva',
      monto: number,
      docPrefix = 'FAC',
      estado: 'Pagado' | 'Anulado' = 'Pagado'
    ) => {
      const id = `CF-${year}-${cfSeq}`;
      const doc = `${docPrefix}-${cfSeq}`;
      cfSeq++;
      cfRows.push({
        'ID Egreso': id,
        'Fecha Giro': makeDateCl(m, day, year),
        Proveedor: proveedor,
        Concepto: concepto,
        Tipo: tipo,
        Estado: estado,
        'N° Documento': doc,
        Monto: monto,
      });
    };

    // 1. Abonos bancarios (MUST be discarded by ETL!)
    addAbono(2, `RECAUDACION GASTOS COMUNES ${monthName.toUpperCase()} LOTE 1`, 24_500_000 + m * 350_000);
    addAbono(12, `DEPOSITO MULTAS Y ESPACIOS COMUNES ${monthName.toUpperCase()}`, 1_850_000);
    addAbono(24, `RECAUDACION GASTOS COMUNES ${monthName.toUpperCase()} LOTE 2`, 19_200_000);

    // 2. Recurring 1:1 Operational Payments
    const adminMonto = m === 1 ? 6_000_000 : 2_850_000;
    addCargo(5, 'TEF JUAN EDUARDO BELTRAN', adminMonto);
    addCf(
      5,
      'Juan Eduardo Beltrán',
      m === 1
        ? 'Honorarios Administración Anual / Gestión Especial - Juan Eduardo Beltrán'
        : `Honorarios Administración ${monthName} - Juan Eduardo Beltrán`,
      'Gasto Operacional',
      adminMonto,
      'BOL'
    );

    const enelMonto = 3_420_000 + m * 85_000;
    addCargo(8, 'PAC ENEL DISTRIBUCION CHILE SA', enelMonto);
    addCf(
      7,
      'Enel Distribución Chile S.A.',
      `Consumo Electricidad Espacios Comunes ${monthName}`,
      'Gasto Operacional',
      enelMonto
    );

    const aguasMonto = 1_940_000 + (m % 4) * 110_000;
    addCargo(10, 'PAGO AGUAS ANDINAS CTA COMUNIDAD', aguasMonto);
    addCf(
      10,
      'Aguas Andinas S.A.',
      `Suministro Agua Potable y Riego ${monthName}`,
      'Gasto Operacional',
      aguasMonto
    );

    const ascensorMonto = 1_480_000;
    addCargo(14, 'TEF SCHINDLER CHILE MANTENCION', ascensorMonto);
    addCf(
      13,
      'Ascensores Schindler Chile S.A.',
      `Contrato Mantención Preventiva 4 Ascensores ${monthName}`,
      'Gasto Operacional',
      ascensorMonto
    );

    // 3. Same-amount tie-break via Fuzzy Glosa (two $450.000 expenses in the same month!)
    addCargo(11, 'TEF JARDINES DEL SUR SPA', 450_000);
    addCargo(16, 'TRF SEGURIDAD ALPHA LTDA', 450_000);
    addCf(
      11,
      'Jardines del Sur SpA',
      `Mantención Áreas Verdes y Poda ${monthName}`,
      'Gasto Operacional',
      450_000
    );
    addCf(
      15,
      'Seguridad Alpha Ltda.',
      `Monitoreo Cámaras CCTV y Alarmas ${monthName}`,
      'Gasto Operacional',
      450_000
    );

    // 4. Level 2 (1:N Subset Sum on the exact same date!)
    if (m === 1) {
      addCargo(20, 'NOMINA PAGO PROVEEDORES Y REMUNERACIONES 20-01', 20_000_000);
      addCf(20, 'Conserjería Turno Día', 'Remuneraciones Conserjes Turno Día Enero', 'Gasto Operacional', 5_400_000, 'REM');
      addCf(20, 'Conserjería Turno Noche', 'Remuneraciones Conserjes Turno Noche Enero', 'Gasto Operacional', 4_850_000, 'REM');
      addCf(20, 'Personal Aseo Edificio', 'Remuneraciones Auxiliares de Aseo Enero', 'Gasto Operacional', 3_650_000, 'REM');
      addCf(20, 'Previred Cotizaciones', 'Leyes Sociales AFP/Isapre/Fonasa Enero', 'Gasto Operacional', 3_900_000, 'PRV');
      addCf(20, 'Metrogas S.A.', 'Consumo Gas Central Calderas Enero', 'Gasto Operacional', 2_200_000, 'FAC');
    } else if (m % 2 === 0 || m === 3 || m === 7 || m === 11) {
      const p1 = 4_200_000 + m * 25_000;
      const p2 = 3_850_000;
      const p3 = 2_950_000;
      const p4 = 1_600_000;
      const totalNomina = p1 + p2 + p3 + p4;
      addCargo(25, `NOMINA REMUNERACIONES Y PREVIRED ${monthName.toUpperCase()}`, totalNomina);
      addCf(25, 'Personal Conserjería', `Sueldos Conserjes ${monthName}`, 'Gasto Operacional', p1, 'REM');
      addCf(25, 'Personal Aseo', `Sueldos Auxiliares Aseo ${monthName}`, 'Gasto Operacional', p2, 'REM');
      addCf(25, 'Previred', `Cotizaciones Previsionales ${monthName}`, 'Gasto Operacional', p3, 'PRV');
      addCf(25, 'Mayordomía', `Sueldo Mayordomo ${monthName}`, 'Gasto Operacional', p4, 'REM');
    } else {
      addCargo(25, `REMUNERACIONES CONSERJERIA ${monthName.toUpperCase()}`, 8_450_000);
      addCf(25, 'Nómina Conserjería y Aseo', `Remuneraciones Totales ${monthName}`, 'Gasto Operacional', 8_450_000, 'REM');
      addCargo(26, `PREVIRED COTIZACIONES ${monthName.toUpperCase()}`, 2_780_000);
      addCf(26, 'Previred S.A.', `Cotizaciones Previsionales ${monthName}`, 'Gasto Operacional', 2_780_000, 'PRV');
    }

    // 5. Fondo de Reserva (Patrimonial charges backed in bank statement!)
    if (m === 2) {
      addCargo(18, 'TEF IMPERMEABILIZACIONES ANDINAS SPA', 7_850_000);
      addCf(
        18,
        'Impermeabilizaciones Andinas SpA',
        'Reparación Mayor e Impermeabilización Techumbre Torre A (Aprobado Asamblea)',
        'Fondo de Reserva',
        7_850_000,
        'FR'
      );
    }
    if (m === 4) {
      addCargo(22, 'TEF HIDROBOMBAS INGENIERIA LTDA', 5_400_000);
      addCf(
        22,
        'Hidrobombas Ingeniería Ltda.',
        'Reemplazo Bombas Impulsoras Sala de Máquinas',
        'Fondo de Reserva',
        5_400_000,
        'FR'
      );
      // Fix C demo: 1 Anulado egreso in Abril that MUST be automatically excluded!
      addCf(
        19,
        'Proveedor Duplicado SpA',
        'Egreso duplicado por error de digitación (Anulado en CF)',
        'Gasto Operacional',
        740_000,
        'FAC',
        'Anulado'
      );
    }
    if (m === 6) {
      addCargo(19, 'PAGO LOTE PROYECTOS PATRIMONIALES JUNIO', 9_300_000);
      addCf(
        19,
        'Ascensores Schindler Chile S.A.',
        'Cambio Cables de Tracción Ascensor 2',
        'Fondo de Reserva',
        6_100_000,
        'FR'
      );
      addCf(
        19,
        'Pinturas y Fachadas Pro Ltda.',
        'Restauración Hall Acceso Principal (Etapa 1)',
        'Fondo de Reserva',
        3_200_000,
        'FR'
      );
    }
    if (m === 9) {
      addCargo(15, 'TEF GENERADORES ELECTRICOS CHILE', 4_950_000);
      addCf(
        15,
        'Generadores Eléctricos Chile S.A.',
        'Overhaul Mayor Grupo Electrógeno de Emergencia',
        'Fondo de Reserva',
        4_950_000,
        'FR'
      );
    }
    if (m === 10) {
      // Fix D demo: N:1 split payment due to daily TEF cap ($6.5M + $5.0M = $11.5M CF egreso!)
      addCargo(18, 'TEF CONSTRUCTORA CUMBRE CUOTA 1 TOPE DIARIO', 6_500_000);
      addCargo(19, 'TEF CONSTRUCTORA CUMBRE CUOTA 2 SALDO', 5_000_000);
      addCf(
        18,
        'Constructora Cumbre Ltda.',
        'Reparación Estructural Estacionamientos Subterráneo -2',
        'Fondo de Reserva',
        11_500_000,
        'FR'
      );
    }
    if (m === 11) {
      addCargo(17, 'TEF PINTURAS Y FACHADAS PRO', 6_750_000);
      addCf(
        17,
        'Pinturas y Fachadas Pro Ltda.',
        'Pintura Integral Fachada Poniente (Cargo a Patrimonio)',
        'Fondo de Reserva',
        6_750_000,
        'FR'
      );
    }

    // 6. Audit Exceptions — Orphan Bank Charges (in Bank, NOT in ComunidadFeliz!)
    if (m === 3) {
      addCargo(28, 'COMISION MANTENCION CTA CTE Y SOBREGIRO NO REGISTRADO', 185_000);
    }
    if (m === 7) {
      addCargo(21, 'CHEQUE COBRADO NRO 884122 SIN RESPALDO CF', 1_240_000);
    }
    if (m === 10) {
      addCargo(29, 'CARGO AUTOMATICO SEGURO INCENDIO DIFERENCIA UF', 632_000);
    }

    // 7. Pending ComunidadFeliz Egresos (in ComunidadFeliz, NOT in Bank -> numero_cartola = NULL)
    if (m === 5) {
      addCf(
        29,
        'Ferretería Industrial Sur',
        'Compra Insumos Eléctricos (Cheque girado pendiente de cobro)',
        'Gasto Operacional',
        318_000,
        'CHQ'
      );
    }
    if (m === 8) {
      addCf(
        27,
        'Climatización Total SpA',
        'Cotización Mantención Caldera (Egreso emitido no pagado en banco)',
        'Fondo de Reserva',
        1_150_000,
        'FR'
      );
    }
    if (m === 12) {
      addCf(
        30,
        'Servicios Legales Condominios',
        'Asesoría Cobranza Judicial Diciembre (Pago en tránsito)',
        'Gasto Operacional',
        890_000,
        'BOL'
      );
      addCargo(30, 'TRF SERVICIOS LEGALES CONDOMINIOS DIFERENCIA', 895_000);
    }

    dataset.push({
      month: m,
      monthName,
      cartolaNumber,
      bankRows,
      cfRows,
    });
  }

  return dataset;
}

export function generateDemoRawSheets(): {
  bankSheets: RawSheetData[];
  cfSheets: RawSheetData[];
  bankMapping: BankColumnMapping;
  cfMapping: CfColumnMapping;
} {
  const dataset = build12MonthDemoDataset();

  const bankHeaders = ['Fecha', 'N° Cartola', 'Glosa', 'Cargos', 'Abonos', 'Saldo'];
  const cfHeaders = [
    'ID Egreso',
    'Fecha Giro',
    'Proveedor',
    'Concepto',
    'Tipo',
    'Estado',
    'N° Documento',
    'Monto',
  ];

  const bankSheets: RawSheetData[] = dataset.map((d, idx) => ({
    id: `Cartolas_Bancarias_2026_Demo.xlsx::${d.monthName}::${idx}`,
    fileName: 'Cartolas_Bancarias_2026_Demo.xlsx',
    sheetName: d.monthName,
    sheetIndex: idx,
    included: true,
    detectedMonth: d.month,
    detectedYear: 2026,
    detectedCartola: d.cartolaNumber,
    headerRowIndex: 0,
    headers: bankHeaders,
    rows: d.bankRows.map((r, rIdx) => ({ ...r, __rowNumber: rIdx + 2 })),
    rawPreviewRows: [
      bankHeaders,
      ...d.bankRows.slice(0, 5).map((r) => bankHeaders.map((h) => r[h as keyof DemoBankRow])),
    ],
  }));

  const cfSheets: RawSheetData[] = dataset.map((d, idx) => ({
    id: `Movimientos_Egreso_CF_2026_Demo.xlsx::${d.monthName}::${idx}`,
    fileName: 'Movimientos_Egreso_CF_2026_Demo.xlsx',
    sheetName: d.monthName,
    sheetIndex: idx,
    included: true,
    detectedMonth: d.month,
    detectedYear: 2026,
    detectedCartola: null,
    headerRowIndex: 0,
    headers: cfHeaders,
    rows: d.cfRows.map((r, rIdx) => ({ ...r, __rowNumber: rIdx + 2 })),
    rawPreviewRows: [
      cfHeaders,
      ...d.cfRows.slice(0, 5).map((r) => cfHeaders.map((h) => r[h as keyof DemoCfRow])),
    ],
  }));

  return {
    bankSheets,
    cfSheets,
    bankMapping: {
      fecha: 'Fecha',
      cargo: 'Cargos',
      abono: 'Abonos',
      saldo: 'Saldo',
      glosa: 'Glosa',
      numeroCartola: 'N° Cartola',
      tipoMovimiento: '',
      signedAmountMode: false,
    },
    cfMapping: {
      fechaGiro: 'Fecha Giro',
      mes: '',
      monto: 'Monto',
      concepto: 'Concepto',
      tipo: 'Tipo',
      categoria: '',
      estado: 'Estado',
      proveedor: 'Proveedor',
      folio: 'N° Documento',
    },
  };
}

export function downloadDemoExcel(which: 'bank' | 'cf') {
  const dataset = build12MonthDemoDataset();
  const wb = XLSX.utils.book_new();

  for (const d of dataset) {
    if (which === 'bank') {
      const ws = XLSX.utils.json_to_sheet(d.bankRows);
      ws['!cols'] = [
        { wch: 13 },
        { wch: 16 },
        { wch: 48 },
        { wch: 15 },
        { wch: 15 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, d.monthName);
    } else {
      const ws = XLSX.utils.json_to_sheet(d.cfRows);
      ws['!cols'] = [
        { wch: 15 },
        { wch: 13 },
        { wch: 30 },
        { wch: 52 },
        { wch: 20 },
        { wch: 12 },
        { wch: 15 },
        { wch: 15 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, d.monthName);
    }
  }

  const fileName =
    which === 'bank'
      ? 'Cartolas_Bancarias_2026_Demo.xlsx'
      : 'Movimientos_Egreso_CF_2026_Demo.xlsx';

  XLSX.writeFile(wb, fileName);
}
