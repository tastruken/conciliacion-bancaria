import * as XLSX from 'xlsx';
import { CfExpense, ReconciliationResult } from '../types/reconciliation';
import { formatDateCl, getMonthName, isEarlyJanuaryCarryoverDate } from './normalizers';

function autoFitColumns(rows: Record<string, unknown>[]): XLSX.ColInfo[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length;
    for (const r of rows.slice(0, 300)) {
      const len = String(r[key] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(54, Math.max(11, maxLen + 3)) };
  });
}

function appendStyledSheet(
  wb: XLSX.WorkBook,
  name: string,
  rows: Record<string, unknown>[]
) {
  const safeRows = rows.length > 0 ? rows : [{ Mensaje: 'Sin registros para esta sección' }];
  const ws = XLSX.utils.json_to_sheet(safeRows);
  ws['!cols'] = autoFitColumns(safeRows);
  XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
}

function todayStamp(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Fix 4: Never print artificial 01/MM/YYYY dates when ComunidadFeliz only provides "Mes".
 */
function formatCfDateForExport(eg: CfExpense): string {
  return eg.hasExactDate ? formatDateCl(eg.fechaGiro) : `${getMonthName(eg.mes)} (solo mes)`;
}

export function exportFullAuditWorkbook(result: ReconciliationResult) {
  const wb = XLSX.utils.book_new();
  const { summary, cargos, egresos, matches } = result;

  const cargoMap = new Map(cargos.map((c) => [c.id, c]));
  const egresoMap = new Map(egresos.map((e) => [e.id, e]));

  // Sheet 1: Resumen Auditoría (Mensual + Totales)
  const resumenRows: Record<string, unknown>[] = summary.monthly
    .filter((m) => m.totalCargosCount > 0 || m.totalEgresosCount > 0)
    .map((m) => ({
      Mes: m.mesNombre,
      'Cargos Banco (Cant.)': m.totalCargosCount,
      'Cargos Banco ($)': m.totalCargosAmount,
      'Cargos Conciliados (Cant.)': m.cargosConciliadosCount,
      'Cargos Conciliados ($)': m.cargosConciliadosAmount,
      'Match 1:1': m.cargos1to1Count,
      'Match 1:N': m.cargos1toNCount,
      'Match N:1 (TEF)': m.cargosNto1Count,
      'Match Manual': m.cargosManualCount,
      'Cargos Huérfanos (Cant.)': m.cargosHuerfanosCount,
      'Cargos Huérfanos ($)': m.cargosHuerfanosAmount,
      '% Cuadratura (Cant.)': `${m.cuadraturaCountPct.toFixed(1)}%`,
      '% Cuadratura ($)': `${m.cuadraturaAmountPct.toFixed(1)}%`,
      'Egresos CF (Cant.)': m.totalEgresosCount,
      'Egresos Sin Cartola (Cant.)': m.egresosPendientesCount,
      'Egresos Sin Cartola ($)': m.egresosPendientesAmount,
      'Gasto Operacional Conciliado ($)': m.gastoOperacionalConciliadoAmount,
      'Fondo de Reserva Conciliado ($)': m.fondoReservaConciliadoAmount,
      'Otros Fondos / Terceros Conciliados ($)': m.otrosFondosConciliadoAmount,
    }));

  resumenRows.push({
    Mes: 'TOTAL ANUAL',
    'Cargos Banco (Cant.)': summary.totalCargosCount,
    'Cargos Banco ($)': summary.totalCargosAmount,
    'Cargos Conciliados (Cant.)': summary.cargosConciliadosCount,
    'Cargos Conciliados ($)': summary.cargosConciliadosAmount,
    'Match 1:1': summary.cargos1to1Count,
    'Match 1:N': summary.cargos1toNCount,
    'Match N:1 (TEF)': summary.cargosNto1Count,
    'Match Manual': summary.cargosManualCount,
    'Cargos Huérfanos (Cant.)': summary.cargosHuerfanosCount,
    'Cargos Huérfanos ($)': summary.cargosHuerfanosAmount,
    '% Cuadratura (Cant.)': `${summary.cuadraturaCountPct.toFixed(1)}%`,
    '% Cuadratura ($)': `${summary.cuadraturaAmountPct.toFixed(1)}%`,
    'Egresos CF (Cant.)': summary.totalEgresosCount,
    'Egresos Sin Cartola (Cant.)': summary.egresosPendientesCount,
    'Egresos Sin Cartola ($)': summary.egresosPendientesAmount,
    'Gasto Operacional Conciliado ($)': summary.gastoOperacionalConciliadoAmount,
    'Fondo de Reserva Conciliado ($)': summary.fondoReservaConciliadoAmount,
    'Otros Fondos / Terceros Conciliados ($)': summary.otrosFondosConciliadoAmount,
  });

  appendStyledSheet(wb, 'Resumen Auditoria', resumenRows);

  // Sheet 2: Consolidado Pareado (supports 1:1, 1:N, N:1 and N:M!)
  const consolidadoRows: Record<string, unknown>[] = [];
  for (const m of matches) {
    const mCargos = m.cargoIds
      .map((id) => cargoMap.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const mEgresos = m.egresoIds
      .map((id) => egresoMap.get(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e));

    if (mCargos.length === 0 || mEgresos.length === 0) continue;

    if (mCargos.length === 1) {
      const cargo = mCargos[0];
      for (const eg of mEgresos) {
        consolidadoRows.push({
          'ID Match': m.id,
          'Tipo Match': m.type,
          Mes: getMonthName(cargo.mes),
          'N° Cartola': m.numeroCartola,
          'ID Cargo Banco': cargo.id,
          'Fecha Cargo Banco': formatDateCl(cargo.fecha),
          'Glosa Banco': cargo.glosa,
          'Monto Cargo Banco': cargo.monto,
          'ID Egreso CF': eg.id,
          'Fecha Giro CF': formatCfDateForExport(eg),
          'Proveedor CF': eg.proveedor,
          'Concepto CF': eg.concepto,
          'Tipo Gasto CF': eg.tipo,
          'Con cargo a Original': eg.tipoOriginal,
          'Monto Egreso CF': eg.monto,
          Relación: `${mCargos.length}:${mEgresos.length}`,
          'Diferencia Grupo': m.diferencia,
          'Confianza %': `${m.confidence}%`,
          'Detalle Pareo': m.reason,
        });
      }
    } else {
      const egSummary = mEgresos.map((e) => `${e.id} (${e.concepto})`).join(' | ');
      const firstEg = mEgresos[0];
      for (const cargo of mCargos) {
        consolidadoRows.push({
          'ID Match': m.id,
          'Tipo Match': m.type,
          Mes: getMonthName(cargo.mes),
          'N° Cartola': cargo.numeroCartola,
          'ID Cargo Banco': cargo.id,
          'Fecha Cargo Banco': formatDateCl(cargo.fecha),
          'Glosa Banco': cargo.glosa,
          'Monto Cargo Banco': cargo.monto,
          'ID Egreso CF': mEgresos.map((e) => e.id).join(', '),
          'Fecha Giro CF': formatCfDateForExport(firstEg),
          'Proveedor CF': firstEg.proveedor,
          'Concepto CF': mEgresos.length === 1 ? firstEg.concepto : egSummary,
          'Tipo Gasto CF': firstEg.tipo,
          'Con cargo a Original': firstEg.tipoOriginal,
          'Monto Egreso CF': m.egresosSuma,
          Relación: `${mCargos.length}:${mEgresos.length}`,
          'Diferencia Grupo': m.diferencia,
          'Confianza %': `${m.confidence}%`,
          'Detalle Pareo': m.reason,
        });
      }
    }
  }
  appendStyledSheet(wb, 'Consolidado Pareado', consolidadoRows);

  // Sheet 3: Egresos CF + N° Cartola (preserving ALL original ComunidadFeliz columns!)
  const cfConCartolaRows = egresos.map((e) => {
    const originalFields: Record<string, unknown> = {};
    for (const h of e.rawHeaders) {
      originalFields[h] = e.rawRow[h] ?? '';
    }
    return {
      Mes: getMonthName(e.mes),
      ...originalFields,
      'N° Cartola': e.numeroCartola ?? '',
      'Estado Conciliación': e.numeroCartola ? 'CONCILIADO' : 'PENDIENTE / SIN CARTOLA',
      'Tipo Match': e.matchType ?? '',
      'ID(s) Cargo Banco': e.matchedCargoIds.join(', '),
      'Clasificación Normalizada': e.tipo,
      'Nota Auditoría': e.matchNotes,
    };
  });
  appendStyledSheet(wb, 'Egresos CF + N° Cartola', cfConCartolaRows);

  // Sheet 4: Cargos Bancarios (Solo Cargos consolidados)
  const cargosRows = cargos.map((c) => ({
    'ID Cargo': c.id,
    Mes: getMonthName(c.mes),
    'N° Cartola': c.numeroCartola,
    Fecha: formatDateCl(c.fecha),
    Glosa: c.glosa,
    'Monto Cargo': c.monto,
    Estado: c.status === 'conciliado' ? 'CONCILIADO' : 'HUÉRFANO (SIN RESPALDO CF)',
    'Tipo Match': c.matchType ?? '',
    'Egresos CF Vinculados': c.matchedEgresoIds.join(', '),
    'Confianza %': c.confidence ? `${c.confidence}%` : '',
    Observación: c.matchNotes,
    'Hoja Origen': `${c.sourceFile} / ${c.sourceSheet}`,
  }));
  appendStyledSheet(wb, 'Cargos Bancarios', cargosRows);

  // Sheet 5: Alertas - Cargos Huérfanos (with Jan 1-10 carryover flag)
  const huerfanosRows = cargos
    .filter((c) => c.status === 'huerfano')
    .map((c) => ({
      'ID Cargo': c.id,
      Mes: getMonthName(c.mes),
      'N° Cartola': c.numeroCartola,
      Fecha: formatDateCl(c.fecha),
      Glosa: c.glosa,
      'Monto Cargo': c.monto,
      'Posible Arrastre': isEarlyJanuaryCarryoverDate(c.fecha)
        ? 'Sí (1–10 Ene: posible devengo Dic. año anterior)'
        : 'No',
      'Archivo / Hoja': `${c.sourceFile} / ${c.sourceSheet}`,
      'Fila Excel': c.sourceRow,
      'Acción Auditoría': 'Revisar respaldo / registrar egreso en ComunidadFeliz',
    }));
  appendStyledSheet(wb, 'Cargos Huerfanos', huerfanosRows);

  // Sheet 6: Alertas - Egresos Pendientes (numero_cartola IS NULL)
  const pendientesRows = egresos
    .filter((e) => e.numeroCartola === null)
    .map((e) => ({
      'ID Egreso': e.id,
      Mes: getMonthName(e.mes),
      'Fecha Giro': formatCfDateForExport(e),
      Proveedor: e.proveedor,
      Concepto: e.concepto,
      Tipo: e.tipo,
      'Con cargo a Original': e.tipoOriginal,
      Folio: e.folio,
      Monto: e.monto,
      'N° Cartola': '',
      'Archivo / Hoja': `${e.sourceFile} / ${e.sourceSheet}`,
      'Acción Auditoría': 'Verificar cheque en tránsito o egreso anulado',
    }));
  appendStyledSheet(wb, 'Egresos Pendientes', pendientesRows);

  // Sheet 7: Reporte Patrimonial - Fondo de Reserva
  const frRows = buildFondoReservaExportRows(result);
  appendStyledSheet(wb, 'Fondo de Reserva', frRows);

  // Sheet 8: Otros Fondos / Terceros Conciliados
  const otrosFondosRows = buildOtrosFondosExportRows(result);
  appendStyledSheet(wb, 'Otros Fondos', otrosFondosRows);

  XLSX.writeFile(wb, `Conciliacion_Bancaria_Auditoria_${todayStamp()}.xlsx`);
}

function buildFondoReservaExportRows(result: ReconciliationResult): Record<string, unknown>[] {
  const cargoMap = new Map(result.cargos.map((c) => [c.id, c]));
  const frConciliados = result.egresos.filter(
    (e) => e.esFondoReserva && e.status === 'conciliado' && e.numeroCartola !== null
  );

  const rows: Record<string, unknown>[] = frConciliados.map((e) => {
    const linkedCargos = e.matchedCargoIds
      .map((id) => cargoMap.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const firstCargo = linkedCargos[0];

    return {
      Mes: getMonthName(e.mes),
      'N° Cartola': e.numeroCartola,
      'Fecha Cargo Banco': firstCargo ? formatDateCl(firstCargo.fecha) : formatCfDateForExport(e),
      'Fecha Giro CF': formatCfDateForExport(e),
      'ID Egreso CF': e.id,
      Proveedor: e.proveedor,
      Concepto: e.concepto,
      'Con cargo a Original': e.tipoOriginal,
      'Folio / Doc': e.folio,
      'Monto Pagado (Patrimonio)': e.monto,
      'Tipo Match': e.matchType ?? '',
      'Glosa(s) Bancaria(s)': linkedCargos.map((c) => c.glosa).join(' + '),
      'Incidencia Cuota Gasto Común': 'NO (Cargo contra Patrimonio / Fondo de Reserva)',
    };
  });

  if (rows.length > 0) {
    const total = frConciliados.reduce((acc, e) => acc + e.monto, 0);
    rows.push({
      Mes: 'TOTAL EJECUTADO FONDO DE RESERVA',
      'N° Cartola': '',
      'Fecha Cargo Banco': '',
      'Fecha Giro CF': '',
      'ID Egreso CF': `${frConciliados.length} partidas`,
      Proveedor: '',
      Concepto: '',
      'Con cargo a Original': '',
      'Folio / Doc': '',
      'Monto Pagado (Patrimonio)': total,
      'Tipo Match': '',
      'Glosa(s) Bancaria(s)': '',
      'Incidencia Cuota Gasto Común': '',
    });
  }

  return rows;
}

function buildOtrosFondosExportRows(result: ReconciliationResult): Record<string, unknown>[] {
  const cargoMap = new Map(result.cargos.map((c) => [c.id, c]));
  const otrosConciliados = result.egresos.filter(
    (e) => e.esOtroFondo && e.status === 'conciliado' && e.numeroCartola !== null
  );

  const rows: Record<string, unknown>[] = otrosConciliados.map((e) => {
    const linkedCargos = e.matchedCargoIds
      .map((id) => cargoMap.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const firstCargo = linkedCargos[0];

    return {
      Mes: getMonthName(e.mes),
      'N° Cartola': e.numeroCartola,
      'Fecha Cargo Banco': firstCargo ? formatDateCl(firstCargo.fecha) : formatCfDateForExport(e),
      'Fecha Giro CF': formatCfDateForExport(e),
      'Fondo (Con cargo a)': e.tipoOriginal,
      Proveedor: e.proveedor,
      Concepto: e.concepto,
      'Folio / Doc': e.folio,
      'Monto Conciliado': e.monto,
      'Tipo Match': e.matchType ?? '',
      'Glosa(s) Bancaria(s)': linkedCargos.map((c) => c.glosa).join(' + '),
    };
  });

  if (rows.length > 0) {
    const total = otrosConciliados.reduce((acc, e) => acc + e.monto, 0);
    rows.push({
      Mes: 'TOTAL OTROS FONDOS / TERCEROS',
      'N° Cartola': '',
      'Fecha Cargo Banco': '',
      'Fecha Giro CF': '',
      'Fondo (Con cargo a)': `${otrosConciliados.length} partidas`,
      Proveedor: '',
      Concepto: '',
      'Folio / Doc': '',
      'Monto Conciliado': total,
      'Tipo Match': '',
      'Glosa(s) Bancaria(s)': '',
    });
  }

  return rows;
}

export function exportFondoReservaOnly(result: ReconciliationResult) {
  const wb = XLSX.utils.book_new();
  appendStyledSheet(wb, 'Fondo de Reserva', buildFondoReservaExportRows(result));
  const otros = buildOtrosFondosExportRows(result);
  if (otros.length > 0) {
    appendStyledSheet(wb, 'Otros Fondos', otros);
  }
  XLSX.writeFile(wb, `Reporte_Patrimonial_Fondo_de_Reserva_${todayStamp()}.xlsx`);
}
