import { describe, expect, it } from 'vitest';
import { DEFAULT_MATCHING_CONFIG, RawSheetData } from '../../types/reconciliation';
import { generateDemoRawSheets } from '../../utils/demoGenerator';
import {
  autoDetectBankMapping,
  autoDetectCfMapping,
  extractBankCharges,
  extractCfExpenses,
} from '../../utils/excelParser';
import {
  classifyExpenseType,
  detectCartolaFromMetadata,
  detectMonthFromLabel,
  detectMonthNameOnly,
  detectPredominantYear,
  detectYearFromText,
  parseClpAmount,
  parseDateValue,
} from '../../utils/normalizers';
import { applyManualMatch, runReconciliation, unmatchByMatchId } from '../matcher';

describe('Normalizers & Prevención de Falsos Positivos (Fixes A, E)', () => {
  it('parsea montos chilenos en distintos formatos a entero CLP exacto', () => {
    expect(parseClpAmount('$ 6.000.000')?.value).toBe(6_000_000);
    expect(parseClpAmount('20.000.000')?.value).toBe(20_000_000);
    expect(parseClpAmount('-1.480.000')).toEqual({
      value: 1_480_000,
      signed: -1_480_000,
      isNegative: true,
    });
    expect(parseClpAmount('(450.000)')?.isNegative).toBe(true);
    expect(parseClpAmount('$6,000,000.00')?.value).toBe(6_000_000);
  });

  it('Fix A: fechas DD/MM sin año respetan el fallbackYear (ej. auditoría 2025)', () => {
    expect(parseDateValue('20/01', 2025)).toMatchObject({
      iso: '2025-01-20',
      year: 2025,
      month: 1,
      inferredYear: true,
    });
    expect(parseDateValue('20/01/2026', 2025)?.iso).toBe('2026-01-20');
    expect(parseDateValue('5-ene-2026')?.iso).toBe('2026-01-05');
    expect(parseDateValue(46042)?.iso).toBe('2026-01-20');
  });

  it('Fix E: evita falsos positivos en N° Cartola (exige dígito) y en Fondo de Reserva', () => {
    // "Cartola Histórica" / "Cartola Cuenta" must NOT become N° Cartola = "Histórica"
    expect(
      detectCartolaFromMetadata([['Cartola Histórica Cuenta Corriente']], 'Enero', 1)
    ).toBe('CART-01');
    expect(
      detectCartolaFromMetadata([['N° Cartola: 2025-04']], 'Abril', 4)
    ).toBe('2025-04');

    // Operational items containing the word "reserva" must NOT be flagged as Fondo de Reserva
    expect(
      classifyExpenseType('Gasto Operacional', 'Limpieza estanque de reserva de agua').esFondoReserva
    ).toBe(false);
    expect(
      classifyExpenseType('', 'Reparación reserva quincho terraza').esFondoReserva
    ).toBe(false);
    expect(
      classifyExpenseType('Fondo de Reserva', 'Reparación techumbre').esFondoReserva
    ).toBe(true);
    expect(classifyExpenseType('FR', 'Cambio bombas').esFondoReserva).toBe(true);
    expect(
      classifyExpenseType('', 'Cargo contra Fondo de Reserva asamblea').esFondoReserva
    ).toBe(true);
  });

  it('ETL-001: detecta años delimitados por guiones bajos o letras sin aceptar secuencias numéricas largas', () => {
    expect(detectYearFromText('Cartola_2025_Enero.xlsx')).toBe(2025);
    expect(detectYearFromText('2025_01')).toBe(2025);
    expect(detectYearFromText('Cartola2025.xlsx')).toBe(2025);
    expect(detectYearFromText('20250115')).toBeNull();
    expect(
      detectPredominantYear([], 'Cartola_2025_Enero.xlsx', '2025_01', [
        { Fecha: '15/01', Cargos: 50000 },
      ])
    ).toBe(2025);
  });
});

describe('ETL Robusto (Fixes B, C, F)', () => {
  it('Fix B: descarta filas bancarias sin fecha válida y las envía a discardedNoDateRows', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'b::nodate',
        fileName: 'Cartola_2025.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: 'CART-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'Glosa', 'Cargos', 'Abonos'],
        rows: [
          { __rowNumber: 2, Fecha: '10/01', Glosa: 'TEF ENEL', Cargos: 1_500_000, Abonos: '' },
          { __rowNumber: 3, Fecha: '', Glosa: 'Intereses devengados período', Cargos: 45_000, Abonos: '' },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos, stats } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2025);
    expect(cargos).toHaveLength(1);
    expect(cargos[0].fecha).toBe('2025-01-10');
    expect(stats.discardedNoDateCount).toBe(1);
    expect(stats.discardedNoDateRows[0].monto).toBe(45_000);
  });

  it('Fix C: excluye automáticamente egresos Anulados / Rechazados de ComunidadFeliz', () => {
    const cfSheets: RawSheetData[] = [
      {
        id: 'cf::anulados',
        fileName: 'Egresos_2025.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Fecha Giro', 'Concepto', 'Tipo', 'Estado', 'Monto'],
        rows: [
          { __rowNumber: 2, 'Fecha Giro': '10/01/2025', Concepto: 'Luz', Tipo: 'Gasto Operacional', Estado: 'Pagado', Monto: 1_500_000 },
          { __rowNumber: 3, 'Fecha Giro': '11/01/2025', Concepto: 'Error digitación', Tipo: 'Gasto Operacional', Estado: 'Anulado', Monto: 900_000 },
          { __rowNumber: 4, 'Fecha Giro': '12/01/2025', Concepto: 'Cheque devuelto', Tipo: 'Gasto Operacional', Estado: 'Rechazado', Monto: 300_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const { egresos, stats } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2025);
    expect(egresos).toHaveLength(1);
    expect(stats.discardedAnuladosCount).toBe(2);
    expect(stats.discardedAnuladosAmount).toBe(1_200_000);
  });

  it('Fix F: respeta selector de hojas (included=false) y sinónimos de encabezados heterogéneos entre hojas', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 's1',
        fileName: 'Cartolas.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2026,
        detectedCartola: 'CART-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'Glosa', 'Cargo'],
        rows: [{ __rowNumber: 2, Fecha: '05/01/2026', Glosa: 'PAGO A', Cargo: 500_000 }],
        rawPreviewRows: [],
      },
      {
        id: 's2',
        fileName: 'Cartolas.xlsx',
        sheetName: 'Febrero',
        sheetIndex: 1,
        included: true,
        detectedMonth: 2,
        detectedYear: 2026,
        detectedCartola: 'CART-02',
        headerRowIndex: 0,
        // Different column names on Sheet 2!
        headers: ['Fecha', 'Descripción', 'Cargos ($)'],
        rows: [{ __rowNumber: 2, Fecha: '05/02/2026', Descripción: 'PAGO B', 'Cargos ($)': 700_000 }],
        rawPreviewRows: [],
      },
      {
        id: 's3',
        fileName: 'Cartolas.xlsx',
        sheetName: 'Resumen Anual',
        sheetIndex: 2,
        included: false, // Unchecked by user!
        detectedMonth: null,
        detectedYear: 2026,
        detectedCartola: 'CART-RES',
        headerRowIndex: 0,
        headers: ['Fecha', 'Glosa', 'Cargo'],
        rows: [{ __rowNumber: 2, Fecha: '01/01/2026', Glosa: 'NO INCLUIR', Cargo: 99_000_000 }],
        rawPreviewRows: [],
      },
    ];

    const mapping = autoDetectBankMapping(bankSheets);
    const { cargos, stats } = extractBankCharges(bankSheets, mapping, 2026);
    expect(stats.includedSheetsCount).toBe(2);
    expect(cargos).toHaveLength(2);
    expect(cargos.map((c) => c.monto)).toEqual([500_000, 700_000]);
  });
});

describe('Motor de Pareo Completo (1:1, 1:N Doble Pasada, N:1 Topes TEF y Manual N:M)', () => {
  it('concilia Demo 12 meses: 1:1 Juan Beltrán, 1:5 $20M, N:1 $11.5M (2 TEFs), Anulado excluido y Manual', () => {
    const demo = generateDemoRawSheets();
    const { cargos, stats: bankStats } = extractBankCharges(demo.bankSheets, demo.bankMapping, 2026);
    const { egresos, stats: cfStats } = extractCfExpenses(demo.cfSheets, demo.cfMapping, 2026);

    expect(bankStats.discardedAbonosCount).toBe(36);
    expect(cfStats.discardedAnuladosCount).toBe(1); // Anulado en Abril excluido!

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);

    // 1. Nivel 1 (1:1) Juan Eduardo Beltrán $6M
    const juanCargo = res.cargos.find((c) => c.mes === 1 && c.monto === 6_000_000);
    expect(juanCargo?.matchType).toBe('1:1');

    // 2. Nivel 2 (1:N) $20M en 5 egresos el 20/01/2026
    const nominaEnero = res.cargos.find((c) => c.fecha === '2026-01-20' && c.monto === 20_000_000);
    expect(nominaEnero?.matchType).toBe('1:N');
    expect(nominaEnero?.matchedEgresoIds).toHaveLength(5);

    // 3. Fix D — Nivel 2 Inverso (N:1): $11.5M Constructora Cumbre en Octubre pagado en 2 TEFs ($6.5M + $5M)!
    const cumbreEgreso = res.egresos.find(
      (e) => e.mes === 10 && e.monto === 11_500_000
    );
    expect(cumbreEgreso?.status).toBe('conciliado');
    expect(cumbreEgreso?.matchType).toBe('N:1');
    expect(cumbreEgreso?.matchedCargoIds).toHaveLength(2);
    expect(cumbreEgreso?.numeroCartola).toBe('CART-2026-10');
    expect(res.summary.cargosNto1Count).toBe(2);

    // 4. Fondo de Reserva conciliados (7 partidas: Feb, Abr, Jun x2, Sep, Oct N:1, Nov)
    expect(res.summary.fondoReservaConciliadoCount).toBe(7);
    expect(res.summary.fondoReservaPendienteCount).toBe(1);

    // 5. Conciliación Manual N:M y Unmatch
    const orphanDic = res.cargos.find((c) => c.mes === 12 && c.status === 'huerfano')!;
    const pendingDic = res.egresos.find((e) => e.mes === 12 && e.numeroCartola === null)!;

    const afterManual = applyManualMatch(
      res,
      [orphanDic.id],
      [pendingDic.id],
      'Ajuste $5.000 comisión'
    );
    expect(afterManual.summary.cargosHuerfanosCount).toBe(3);
    expect(afterManual.egresos.find((e) => e.id === pendingDic.id)?.numeroCartola).toBe(
      'CART-2026-12'
    );

    const afterUnmatch = unmatchByMatchId(
      afterManual,
      afterManual.egresos.find((e) => e.id === pendingDic.id)!.matchId!
    );
    expect(afterUnmatch.summary.cargosHuerfanosCount).toBe(4);
    expect(afterUnmatch.egresos.find((e) => e.id === pendingDic.id)?.numeroCartola).toBeNull();
  });

  it('Fix G: Nivel 2 corre 2ª pasada automática con desfase ±2 días cuando nómina se carga 2 días después del giro', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'b::g',
        fileName: 'B.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2026,
        detectedCartola: 'CART-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'Glosa', 'Cargos'],
        // Bank charges on Jan 22 (2 days after CF giro on Jan 20!)
        rows: [{ __rowNumber: 2, Fecha: '22/01/2026', Glosa: 'NOMINA PROVEEDORES', Cargos: 5_000_000 }],
        rawPreviewRows: [],
      },
    ];
    const cfSheets: RawSheetData[] = [
      {
        id: 'c::g',
        fileName: 'C.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2026,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Fecha Giro', 'Concepto', 'Tipo', 'Monto'],
        rows: [
          { __rowNumber: 2, 'Fecha Giro': '20/01/2026', Concepto: 'Proveedor 1', Tipo: 'Gasto Operacional', Monto: 3_100_000 },
          { __rowNumber: 3, 'Fecha Giro': '20/01/2026', Concepto: 'Proveedor 2', Tipo: 'Gasto Operacional', Monto: 1_900_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2026);
    const { egresos } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2026);

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);
    expect(res.summary.cargosConciliadosCount).toBe(1);
    expect(res.cargos[0].matchType).toBe('1:N');
    expect(res.cargos[0].matchNotes).toContain('2ª pasada');
    expect(res.egresos.every((e) => e.numeroCartola === 'CART-01')).toBe(true);
  });

  it('Fix D manual N:1 concatena múltiples N° Cartola cuando cargos pertenecen a meses/cartolas distintas', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'b::n1',
        fileName: 'B.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2026,
        detectedCartola: 'CART-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          { __rowNumber: 2, Fecha: '31/01/2026', 'N° Cartola': 'CART-01', Glosa: 'TEF 1', Cargos: 6_000_000 },
          { __rowNumber: 3, Fecha: '01/02/2026', 'N° Cartola': 'CART-02', Glosa: 'TEF 2', Cargos: 4_000_000 },
        ],
        rawPreviewRows: [],
      },
    ];
    const cfSheets: RawSheetData[] = [
      {
        id: 'c::n1',
        fileName: 'C.xlsx',
        sheetName: 'Enero',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2026,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Fecha Giro', 'Concepto', 'Tipo', 'Monto'],
        rows: [
          { __rowNumber: 2, 'Fecha Giro': '31/01/2026', Concepto: 'Obra Mayor', Tipo: 'Fondo de Reserva', Monto: 10_000_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2026);
    const { egresos } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2026);

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);
    expect(res.summary.cargosNto1Count).toBe(2);
    expect(res.egresos[0].numeroCartola).toBe('CART-01, CART-02');
    expect(res.egresos[0].matchedCargoIds).toHaveLength(2);
  });

  it('soporta columna única con signo y prioridad de mes por nombre de archivo', () => {
    expect(detectMonthNameOnly('Hoja1')).toBeNull();
    expect(detectMonthFromLabel('Cartola_Febrero_2026.xlsx')).toBe(2);

    const signedBankSheets: RawSheetData[] = [
      {
        id: 'signed::1',
        fileName: 'Cartola_Febrero_2026.xlsx',
        sheetName: 'Hoja1',
        sheetIndex: 0,
        included: true,
        detectedMonth: 2,
        detectedYear: 2026,
        detectedCartola: 'CART-02',
        headerRowIndex: 0,
        headers: ['Fecha', 'Descripcion', 'Monto', 'Saldo'],
        rows: [
          { __rowNumber: 2, Fecha: '05/02/2026', Descripcion: 'DEPOSITO GASTO COMUN', Monto: 15_000_000, Saldo: 30_000_000 },
          { __rowNumber: 3, Fecha: '06/02/2026', Descripcion: 'TEF ENEL DISTRIBUCION', Monto: -2_500_000, Saldo: 27_500_000 },
          { __rowNumber: 4, Fecha: '07/02/2026', Descripcion: 'TOTAL GENERAL', Monto: -2_500_000, Saldo: 27_500_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const mapping = autoDetectBankMapping(signedBankSheets);
    expect(mapping.signedAmountMode).toBe(true);

    const { cargos, stats } = extractBankCharges(signedBankSheets, mapping, 2026);
    expect(stats.discardedAbonosCount).toBe(1);
    expect(stats.discardedOtherRowsCount).toBe(1);
    expect(cargos).toHaveLength(1);
    expect(cargos[0].monto).toBe(2_500_000);
  });

  it('regresión: montos de 5 dígitos (95200, 13989, 82000) nunca causan Maximum call stack size exceeded y soporta CF real con columna Mes + Con cargo a + reversas negativas + Liberty N:1', () => {
    // Regression check for infinite recursion bug in parseDateValue
    expect(parseDateValue(95200, 2025)).toBeNull();
    expect(parseDateValue('95200', 2025)).toBeNull();
    expect(parseDateValue(13989, 2025)).toBeNull();
    expect(parseDateValue('13989', 2025)).toBeNull();
    expect(parseDateValue(82000, 2025)).toBeNull();

    const bankSheets: RawSheetData[] = [
      {
        id: 'real::bank',
        fileName: 'Cartolas_2025.csv',
        sheetName: 'Cartolas',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: 'CART-2025-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          { __rowNumber: 2, Fecha: '2025-01-07', 'N° Cartola': 'CART-2025-01', Glosa: 'COMISION MENSUAL ADM. BNC. CONVENI', Cargos: 13989 },
          { __rowNumber: 3, Fecha: '2025-01-14', 'N° Cartola': 'CART-2025-01', Glosa: 'TRASPASO A:Administracion Cuadrant', Cargos: 82000 },
          { __rowNumber: 4, Fecha: '2025-02-06', 'N° Cartola': 'CART-2025-02', Glosa: 'TRASPASO A:Liberty Compania De Seg', Cargos: 5_000_000 },
          { __rowNumber: 5, Fecha: '2025-02-06', 'N° Cartola': 'CART-2025-02', Glosa: 'TRASPASO A:Liberty Compania De Seg', Cargos: 275_000 },
          { __rowNumber: 6, Fecha: '2025-02-06', 'N° Cartola': 'CART-2025-02', Glosa: 'Pago Instituciones Previsionales', Cargos: 2_102_678 },
        ],
        rawPreviewRows: [],
      },
    ];

    const cfSheets: RawSheetData[] = [
      {
        id: 'real::cf',
        fileName: 'Egresos_CF_2025.csv',
        sheetName: 'Egresos',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Folio', 'Categoría', 'Proveedor', 'Descripción', 'Con cargo a', 'Monto', 'Mes'],
        rows: [
          { __rowNumber: 2, Folio: 6015, Categoría: '1. Gastos de Administración', Proveedor: 'Banco De Chile', Descripción: 'Comision Bancaria Enero 2025', 'Con cargo a': 'Gasto común', Monto: 13989, Mes: 'Enero' },
          { __rowNumber: 3, Folio: 6014, Categoría: '1. Gastos de Administración', Proveedor: 'Gilda Miranda', Descripción: 'Legalizacion Escritura', 'Con cargo a': 'Gasto común', Monto: 82000, Mes: 'Enero' },
          { __rowNumber: 4, Folio: 6064, Categoría: '1. Gastos de Administración', Proveedor: 'Liberty Seguros Generales', Descripción: 'Cuota 6 Seguro Esp. Comunes', 'Con cargo a': 'Distribuido', Monto: 5_275_000, Mes: 'Enero' },
          { __rowNumber: 5, Folio: 6066, Categoría: '6. Leyes Sociales', Proveedor: 'Previred', Descripción: 'Cotizaciones Previsionales Enero 2025', 'Con cargo a': 'Gasto común', Monto: 2_102_678, Mes: 'Enero' },
          { __rowNumber: 6, Folio: 6086, Categoría: '3. Gastos de Mantención', Proveedor: 'Ascensores Schindler', Descripción: 'Reversa Cobros Facturas Pagadas Ascensores', 'Con cargo a': 'Distribuido', Monto: -7_999_999, Mes: 'Febrero' },
          { __rowNumber: 7, Folio: 6809, Categoría: '1. Gastos de Administración', Proveedor: 'TGR', Descripción: 'Pago cuota 1 Multa', 'Con cargo a': 'Fondo de reserva', Monto: 900_445, Mes: 'Septiembre' },
        ],
        rawPreviewRows: [],
      },
    ];

    const bankMapping = autoDetectBankMapping(bankSheets);
    const cfMapping = autoDetectCfMapping(cfSheets);
    expect(cfMapping.mes).toBe('Mes');
    expect(cfMapping.tipo).toBe('Con cargo a');
    expect(cfMapping.categoria).toBe('Categoría');

    const { cargos } = extractBankCharges(bankSheets, bankMapping, 2025);
    const { egresos, stats: cfStats } = extractCfExpenses(cfSheets, cfMapping, 2025);

    expect(cargos).toHaveLength(5);
    expect(cfStats.discardedReversasCount).toBe(1); // -7.999.999 excluded
    expect(cfStats.fondoReservaCount).toBe(1); // Con cargo a = "Fondo de reserva" detected!

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);
    // 13989 (1:1 Ene), 2102678 (1:1 Ene->Feb), Liberty 5M+275k (N:1 Ene->Feb) match;
    // Notice 82000 has nominal glosa "TRASPASO A:Administracion Cuadrant" vs "Gilda Miranda" (fuzzy = 0),
    // which is non-round (82000 % 5000 !== 0) so Phase 1B matches it cleanly with lower confidence!
    expect(res.summary.cargosConciliadosCount).toBe(5);
    expect(res.summary.cargosNto1Count).toBe(2);
    const liberty = res.egresos.find((e) => e.monto === 5_275_000);
    expect(liberty?.matchType).toBe('N:1');
    expect(liberty?.numeroCartola).toBe('CART-2025-02');
  });

  it('Kennedy 2025: 1:N por mismo Folio (cuotas), 1:N compuesto por proveedor (Enel), anti-colisión Ene 1-10, 3 niveles de fondos y desfase anual de cheques', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'k::bank',
        fileName: 'Cartolas_Kennedy_2025.xlsx',
        sheetName: 'Cartolas',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: 'CART-2025-01',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          // 1. Arrastre Dic 2024: Alberto Uranga $100.000 el 02/01 -> MUST NOT collide with Administración Kennedy $100.000!
          { __rowNumber: 2, Fecha: '2025-01-02', 'N° Cartola': 'CART-2025-01', Glosa: 'TRASPASO A:Alberto Uranga', Cargos: 100_000 },
          // 2. Wens Victome: Jan 2 (Dec 2024 carryover) vs Jan 31 (actual Jan 2025 salary) -> Jan 31 should win!
          { __rowNumber: 3, Fecha: '2025-01-02', 'N° Cartola': 'CART-2025-01', Glosa: 'TRASPASO A:Wens Victome', Cargos: 411_824 },
          { __rowNumber: 4, Fecha: '2025-01-31', 'N° Cartola': 'CART-2025-01', Glosa: 'TRASPASO A:Wens Victome', Cargos: 411_824 },
          // 3. Compound same-provider Enel Torre A + Piscina (Pago Servicio en Internet $1.563.863 on Feb 6 for Jan billing!)
          { __rowNumber: 5, Fecha: '2025-02-06', 'N° Cartola': 'CART-2025-02', Glosa: 'Pago Servicio en Internet', Cargos: 1_563_863 },
          // 4. Same-folio 1:N (Folio 6360 = 2 cuotas of $444.941 = $889.882 paid on Jun 24!)
          { __rowNumber: 6, Fecha: '2025-06-24', 'N° Cartola': 'CART-2025-06', Glosa: 'TRASPASO A:Sociedad De Inversiones', Cargos: 889_882 },
          // 5. Same-folio 1:N (Folio 6614 = 2 cuotas of $650.000 = $1.300.000 paid on Sep 8!)
          { __rowNumber: 7, Fecha: '2025-09-08', 'N° Cartola': 'CART-2025-09', Glosa: 'TRASPASO A:Juan Beltran San Martin', Cargos: 1_300_000 },
          // 6. Delayed check (>1 month): $83.878 issued in Mayo, cashed in Octubre!
          { __rowNumber: 8, Fecha: '2025-10-28', 'N° Cartola': 'CART-2025-10', Glosa: 'CHEQUE PAGADO POR CAJA', Cargos: 83_878 },
        ],
        rawPreviewRows: [],
      },
    ];

    const cfSheets: RawSheetData[] = [
      {
        id: 'k::cf',
        fileName: 'Egresos_Kennedy_2025.xlsx',
        sheetName: 'Egresos',
        sheetIndex: 0,
        included: true,
        detectedMonth: 1,
        detectedYear: 2025,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Folio', 'Categoría', 'Proveedor', 'Descripción', 'Con cargo a', 'Monto', 'Mes'],
        rows: [
          { __rowNumber: 2, Folio: 6061, Categoría: '1. Gastos de Administración', Proveedor: 'Administración Kennedy', Descripción: 'Devolucion Garantia Mudanza D151', 'Con cargo a': 'Fondo Garantías de Mudanza', Monto: 100_000, Mes: 'Enero' },
          { __rowNumber: 3, Folio: 6042, Categoría: '7. Remuneraciones', Proveedor: 'Wens Victome', Descripción: 'Liquidación de enero - 2025', 'Con cargo a': 'Gasto común', Monto: 411_824, Mes: 'Enero' },
          { __rowNumber: 4, Folio: 6032, Categoría: '2. Gastos de Consumo', Proveedor: 'Enel Distribucion Chile S.A.', Descripción: 'Consumo Electrico Torre A', 'Con cargo a': 'Distribuido', Monto: 1_335_520, Mes: 'Enero' },
          { __rowNumber: 5, Folio: 6059, Categoría: '2. Gastos de Consumo', Proveedor: 'Enel Distribucion Chile S.A.', Descripción: 'Consumo Electrico Piscina Enero', 'Con cargo a': 'Gasto común', Monto: 228_343, Mes: 'Enero' },
          { __rowNumber: 6, Folio: 6360, Categoría: '1. Gastos de Administración', Proveedor: 'Soc. De Inversiones Mth Ltda.', Descripción: 'Compra uniformes de invierno 2025', 'Con cargo a': 'Gasto común', Monto: 444_941, Mes: 'Junio' },
          { __rowNumber: 7, Folio: 6360, Categoría: '1. Gastos de Administración', Proveedor: 'Soc. De Inversiones Mth Ltda.', Descripción: 'Compra uniformes de invierno 2025', 'Con cargo a': 'Gasto común', Monto: 444_941, Mes: 'Julio' },
          { __rowNumber: 8, Folio: 6614, Categoría: '1. Gastos de Administración', Proveedor: 'Juan Beltran San Martin', Descripción: 'Auditoría proceso año 2022', 'Con cargo a': 'Gasto común', Monto: 650_000, Mes: 'Septiembre' },
          { __rowNumber: 9, Folio: 6614, Categoría: '1. Gastos de Administración', Proveedor: 'Juan Beltran San Martin', Descripción: 'Auditoría proceso año 2022', 'Con cargo a': 'Gasto común', Monto: 650_000, Mes: 'Octubre' },
          { __rowNumber: 10, Folio: 6323, Categoría: '7. Remuneraciones', Proveedor: 'Yoel Smith Herrera Arena', Descripción: 'Finiquito', 'Con cargo a': 'Gasto común', Monto: 83_878, Mes: 'Mayo' },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2025);
    const { egresos, stats: cfStats } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2025);

    // 3-tier fund classification: Fondo Garantías de Mudanza -> Otros Fondos / Terceros!
    expect(cfStats.otrosFondosCount).toBe(1);
    expect(cfStats.otrosFondosAmount).toBe(100_000);
    expect(egresos[0].tipo).toBe('Otros Fondos / Terceros');

    // User custom override promotes "Fondo Garantías de Mudanza" -> "Fondo de Reserva"
    const overridden = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2025, {
      'Fondo Garantías de Mudanza': 'Fondo de Reserva',
    });
    expect(overridden.stats.fondoReservaCount).toBe(1);

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);

    // 1. Alberto Uranga ($100k Jan 2) stays orphan (flagged as earlyJanOrphans) instead of colliding with Admin Kennedy!
    const alberto = res.cargos.find((c) => c.glosa.includes('Alberto Uranga'))!;
    expect(alberto.status).toBe('huerfano');
    expect(res.summary.earlyJanOrphansCount).toBe(2); // Alberto Uranga Jan 2 + Wens Victome Jan 2!

    // 2. Wens Victome Jan 31 wins the Jan 2025 salary egreso (NOT Jan 2 carryover!)
    const wensJan31 = res.cargos.find((c) => c.fecha === '2025-01-31' && c.glosa.includes('Wens'))!;
    const wensJan02 = res.cargos.find((c) => c.fecha === '2025-01-02' && c.glosa.includes('Wens'))!;
    expect(wensJan31.status).toBe('conciliado');
    expect(wensJan02.status).toBe('huerfano');

    // 3. Compound same-provider Enel ($1.563.863 = 1.335.520 + 228.343) matched as 1:N!
    const enelCompound = res.cargos.find((c) => c.monto === 1_563_863)!;
    expect(enelCompound.status).toBe('conciliado');
    expect(enelCompound.matchType).toBe('1:N');
    expect(enelCompound.matchedEgresoIds).toHaveLength(2);

    // 4. Same-Folio 6360 ($889.882 = 2 x $444.941) & Folio 6614 ($1.300.000 = 2 x $650.000) matched as 1:N!
    const folio6360 = res.cargos.find((c) => c.monto === 889_882)!;
    expect(folio6360.status).toBe('conciliado');
    expect(folio6360.matchType).toBe('1:N');
    expect(folio6360.matchedEgresoIds).toHaveLength(2);

    const folio6614 = res.cargos.find((c) => c.monto === 1_300_000)!;
    expect(folio6614.status).toBe('conciliado');
    expect(folio6614.matchType).toBe('1:N');
    expect(folio6614.matchedEgresoIds).toHaveLength(2);

    // 5. Delayed check $83.878 (Mayo -> Octubre) matched via final annual fallback!
    const cheque = res.cargos.find((c) => c.monto === 83_878)!;
    expect(cheque.status).toBe('conciliado');
    expect(cheque.matchType).toBe('1:1');
  });

  it('v3 auditoría: blindaje 2C (sin cruces fuzzy=0), blindaje 2D-1 (stop word "servicios" y proveedor único) y chip Mixto', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'v3::bank',
        fileName: 'Cartolas.xlsx',
        sheetName: 'Septiembre',
        sheetIndex: 0,
        included: true,
        detectedMonth: 9,
        detectedYear: 2025,
        detectedCartola: 'CART-2025-09',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          // Bug 1: Carlos Barros ($285.600) must NOT match Folio 6500 of Servicios Industriales (2 x $142.800)!
          { __rowNumber: 2, Fecha: '2025-09-04', 'N° Cartola': 'CART-2025-09', Glosa: 'TRASPASO A:Carlos Barros Diaz', Cargos: 285_600 },
          // Bug 2: Servicios Integrales Y ($928.200) must NOT mix 3 unrelated providers sharing only the word "servicios"!
          { __rowNumber: 3, Fecha: '2025-09-04', 'N° Cartola': 'CART-2025-09', Glosa: 'TRASPASO A:Servicios Integrales Y', Cargos: 928_200 },
        ],
        rawPreviewRows: [],
      },
    ];

    const cfSheets: RawSheetData[] = [
      {
        id: 'v3::cf',
        fileName: 'Egresos.xlsx',
        sheetName: 'Septiembre',
        sheetIndex: 0,
        included: true,
        detectedMonth: 9,
        detectedYear: 2025,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Folio', 'Categoría', 'Proveedor', 'Descripción', 'Con cargo a', 'Monto', 'Mes'],
        rows: [
          // Folio 6500 (2 x 142.800 = 285.600) belongs to Servicios Industriales, NOT Carlos Barros!
          { __rowNumber: 2, Folio: 6500, Categoría: '5. Gastos de Reparación', Proveedor: 'Servicios Industriales y Construccion SPA', Descripción: 'Transporte petróleo', 'Con cargo a': 'Gasto común', Monto: 142_800, Mes: 'Agosto' },
          { __rowNumber: 3, Folio: 6500, Categoría: '5. Gastos de Reparación', Proveedor: 'Servicios Industriales y Construccion SPA', Descripción: 'Transporte petróleo', 'Con cargo a': 'Gasto común', Monto: 142_800, Mes: 'Septiembre' },
          // 3 unrelated providers whose amounts happen to sum to 928.200 (400.000 + 300.000 + 228.200)
          { __rowNumber: 4, Folio: 6601, Categoría: '3. Gastos de Mantención', Proveedor: 'Los Coihues Servicios Spa', Descripción: 'Servicio destape', 'Con cargo a': 'Gasto común', Monto: 400_000, Mes: 'Septiembre' },
          { __rowNumber: 5, Folio: 6602, Categoría: '3. Gastos de Mantención', Proveedor: 'David Carvajal Servicios', Descripción: 'Servicio fumigación', 'Con cargo a': 'Gasto común', Monto: 300_000, Mes: 'Septiembre' },
          { __rowNumber: 6, Folio: 6603, Categoría: '3. Gastos de Mantención', Proveedor: 'Compañía Nacional de Servicios', Descripción: 'Servicio bomba', 'Con cargo a': 'Gasto común', Monto: 228_200, Mes: 'Septiembre' },
          // Bug 3: Mixed "Con cargo a" label ("Fondo de Inversiones en DAP") across two Categories
          { __rowNumber: 7, Folio: 6201, Categoría: 'Fondo de Reserva', Proveedor: 'Banco De Chile', Descripción: 'DAP 1', 'Con cargo a': 'Fondo de Inversiones en DAP', Monto: 13_796_888, Mes: 'Abril' },
          { __rowNumber: 8, Folio: 73035, Categoría: '1. Gastos de Administración', Proveedor: 'Banco De Chile', Descripción: 'DAP Dic', 'Con cargo a': 'Fondo de Inversiones en DAP', Monto: 32_250_253, Mes: 'Diciembre' },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2025);
    const { egresos, stats: cfStats } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2025);

    // Bug 3: Verify mixed chip metadata!
    const dapChip = cfStats.uniqueTipoValues.find((u) => u.label === 'Fondo de Inversiones en DAP')!;
    expect(dapChip.isMixed).toBe(true);
    expect(dapChip.breakdown['Fondo de Reserva']?.count).toBe(1);
    expect(dapChip.breakdown['Otros Fondos / Terceros']?.count).toBe(1);

    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);

    // Bug 1 & Bug 2: Neither charge should produce a false cross-provider 1:N match!
    expect(res.cargos[0].status).toBe('huerfano');
    expect(res.cargos[1].status).toBe('huerfano');
  });

  it('ETL-02: detectMonthFromLabel detecta formatos año-mes y mes-año sin falsos positivos', () => {
    expect(detectMonthFromLabel('03/2026')).toBe(3);
    expect(detectMonthFromLabel('03-2026')).toBe(3);
    expect(detectMonthFromLabel('2026-04')).toBe(4);
    expect(detectMonthFromLabel('2026/12')).toBe(12);
    expect(detectMonthFromLabel('Egresos_03_2026.xlsx')).toBe(3);
    expect(detectMonthFromLabel('2026')).toBeNull();
    expect(detectMonthFromLabel('15-2026')).toBeNull();
  });

  it('MATCH-01: N:1 con fecha exacta bloquea cargos nominales con fuzzy === 0 y permite cargos del mismo proveedor', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'match01::bank',
        fileName: 'Cartola.xlsx',
        sheetName: 'Abril',
        sheetIndex: 0,
        included: true,
        detectedMonth: 4,
        detectedYear: 2026,
        detectedCartola: 'CART-2026-04',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          { __rowNumber: 2, Fecha: '2026-04-10', 'N° Cartola': 'CART-2026-04', Glosa: 'TRASPASO A:Juan Perez', Cargos: 500_000 },
          { __rowNumber: 3, Fecha: '2026-04-11', 'N° Cartola': 'CART-2026-04', Glosa: 'TRASPASO A:Maria Lopez', Cargos: 300_000 },
          { __rowNumber: 4, Fecha: '2026-04-12', 'N° Cartola': 'CART-2026-04', Glosa: 'TRASPASO A:Ascensores Otis', Cargos: 250_000 },
          { __rowNumber: 5, Fecha: '2026-04-13', 'N° Cartola': 'CART-2026-04', Glosa: 'TRASPASO A:Ascensores Otis', Cargos: 150_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const cfSheets: RawSheetData[] = [
      {
        id: 'match01::cf',
        fileName: 'Egresos.xlsx',
        sheetName: 'Abril',
        sheetIndex: 0,
        included: true,
        detectedMonth: 4,
        detectedYear: 2026,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Folio', 'Categoría', 'Proveedor', 'Descripción', 'Con cargo a', 'Monto', 'Fecha Giro'],
        rows: [
          { __rowNumber: 2, Folio: 7001, Categoría: '3. Gastos de Mantención', Proveedor: 'Ascensores Otis', Descripción: 'Mantención ascensor', 'Con cargo a': 'Gasto común', Monto: 800_000, 'Fecha Giro': '2026-04-12' },
          { __rowNumber: 3, Folio: 7002, Categoría: '3. Gastos de Mantención', Proveedor: 'Ascensores Otis', Descripción: 'Repuesto ascensor', 'Con cargo a': 'Gasto común', Monto: 400_000, 'Fecha Giro': '2026-04-12' },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2026);
    const { egresos } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2026);
    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);

    const juan = res.cargos.find((c) => c.glosa.includes('Juan Perez'))!;
    const maria = res.cargos.find((c) => c.glosa.includes('Maria Lopez'))!;
    const otisCargos = res.cargos.filter((c) => c.glosa.includes('Ascensores Otis'));
    const otis800 = res.egresos.find((e) => e.monto === 800_000)!;
    const otis400 = res.egresos.find((e) => e.monto === 400_000)!;

    expect(juan.status).toBe('huerfano');
    expect(maria.status).toBe('huerfano');
    expect(otis800.status).toBe('pendiente');
    expect(otis400.status).toBe('conciliado');
    expect(otis400.matchType).toBe('N:1');
    expect(otisCargos.every((c) => c.status === 'conciliado' && c.matchType === 'N:1')).toBe(true);
  });

  it('MATCH-02: Pasada 2C descarta tempranamente folios cuya suma es menor al cargo y mantiene 1:N exacto en folio válido', () => {
    const bankSheets: RawSheetData[] = [
      {
        id: 'match02::bank',
        fileName: 'Cartola.xlsx',
        sheetName: 'Mayo',
        sheetIndex: 0,
        included: true,
        detectedMonth: 5,
        detectedYear: 2026,
        detectedCartola: 'CART-2026-05',
        headerRowIndex: 0,
        headers: ['Fecha', 'N° Cartola', 'Glosa', 'Cargos'],
        rows: [
          { __rowNumber: 2, Fecha: '2026-05-15', 'N° Cartola': 'CART-2026-05', Glosa: 'TRASPASO A:Jardines Sur', Cargos: 300_000 },
        ],
        rawPreviewRows: [],
      },
    ];

    const cfSheets: RawSheetData[] = [
      {
        id: 'match02::cf',
        fileName: 'Egresos.xlsx',
        sheetName: 'Mayo',
        sheetIndex: 0,
        included: true,
        detectedMonth: 5,
        detectedYear: 2026,
        detectedCartola: null,
        headerRowIndex: 0,
        headers: ['Folio', 'Categoría', 'Proveedor', 'Descripción', 'Con cargo a', 'Monto', 'Mes'],
        rows: [
          // Folio 8100: suma 200.000 < 300.000 (descartado tempranamente)
          { __rowNumber: 2, Folio: 8100, Categoría: '3. Gastos de Mantención', Proveedor: 'Jardines Sur', Descripción: 'Poda 1', 'Con cargo a': 'Gasto común', Monto: 100_000, Mes: 'Mayo' },
          { __rowNumber: 3, Folio: 8100, Categoría: '3. Gastos de Mantención', Proveedor: 'Jardines Sur', Descripción: 'Poda 2', 'Con cargo a': 'Gasto común', Monto: 100_000, Mes: 'Mayo' },
          // Folio 8200: suma 300.000 exacto en 2 cuotas
          { __rowNumber: 4, Folio: 8200, Categoría: '3. Gastos de Mantención', Proveedor: 'Jardines Sur', Descripción: 'Cuota 1 jardines', 'Con cargo a': 'Gasto común', Monto: 180_000, Mes: 'Abril' },
          { __rowNumber: 5, Folio: 8200, Categoría: '3. Gastos de Mantención', Proveedor: 'Jardines Sur', Descripción: 'Cuota 2 jardines', 'Con cargo a': 'Gasto común', Monto: 120_000, Mes: 'Mayo' },
        ],
        rawPreviewRows: [],
      },
    ];

    const { cargos } = extractBankCharges(bankSheets, autoDetectBankMapping(bankSheets), 2026);
    const { egresos } = extractCfExpenses(cfSheets, autoDetectCfMapping(cfSheets), 2026);
    const res = runReconciliation(cargos, egresos, DEFAULT_MATCHING_CONFIG);

    expect(res.cargos[0].status).toBe('conciliado');
    expect(res.cargos[0].matchType).toBe('1:N');
    expect(res.cargos[0].matchedEgresoIds).toHaveLength(2);
    expect(res.egresos.filter((e) => e.folio === '8200').every((e) => e.status === 'conciliado')).toBe(true);
    expect(res.egresos.filter((e) => e.folio === '8100').every((e) => e.status === 'pendiente')).toBe(true);
  });
});
