// ============================================================================
// GENERADOR DE REPORTE DE AUDITORÍA MULTI-HOJA (.xlsx) CON SHEETJS (0% PÉRDIDA)
// ============================================================================

import * as XLSX from 'xlsx';
import { ResultadoPipelineConciliacion } from '../models/schema.js';

/**
 * Genera y descarga un archivo Excel con 6 pestañas de auditoría completa:
 * 1. RESUMEN: Cuadratura mensual, cargos, abonos, egresos, conciliado y duplicados.
 * 2. MATCH CHECK: Cruce detallado Banco vs ERP con folios, métodos y marcas de duplicado.
 * 3. HUÉRFANOS BANCO: Cargos bancarios sin respaldo en el ERP.
 * 4. HUÉRFANOS ERP: Folios del ERP sin pago comprobado en el banco.
 * 5. DUPLICADOS DETECTADOS: Todos los movimientos o folios repetidos (1 de N, 2 de N...).
 * 6. EXCEPCIONES & ABONOS: DAPs, comisiones, reversos y abonos/ingresos.
 */
export function exportarReporteAuditoria(
  resultado: ResultadoPipelineConciliacion,
  nombreArchivo: string = 'Reporte_Auditoria_Conciliacion_2026.xlsx'
): void {
  const wb = XLSX.utils.book_new();


  const resumenRows = resultado.resumen_mensual.map((r) => ({
    'Mes': r.mes,
    'Cargos Banco ($)': r.total_cargos_banco,
    'Abonos Banco ($)': r.total_abonos_banco,
    'Egresos ERP ($)': r.total_egresos_erp,
    'Total Conciliado ($)': r.total_conciliado,
    'Diferencia Neta ($)': r.diferencia_neta,
    'Huérfanos Banco ($)': r.partidas_huerfanas_banco_monto,
    'Huérfanos ERP ($)': r.partidas_huerfanas_erp_monto,
    'Duplicados Banco': r.duplicados_banco_cantidad,
    'Duplicados ERP': r.duplicados_erp_cantidad,
    'Estado': r.cuadra_perfecto ? 'CUADRA' : 'CON PENDIENTES'
  }));
  const wsResumen = XLSX.utils.json_to_sheet(resumenRows);
  XLSX.utils.book_append_sheet(wb, wsResumen, 'RESUMEN');

  // -------------------------------------------------------------
  // HOJA 2: MATCH CHECK (DETALLE DE CONCILIACIÓN)
  // -------------------------------------------------------------
  const matchRows = resultado.matches.map((m) => ({
    'Línea Banco': m.movimiento_banco?.orden_linea || '',
    'Fecha Banco': m.movimiento_banco?.fecha_movimiento || '',
    'Glosa Banco': m.movimiento_banco?.glosa_original || '',
    'Destinatario Extraído': m.movimiento_banco?.destinatario_extraido || '',
    'N° de Documento': m.movimiento_banco?.numero_documento || '',
    'Sucursal': m.movimiento_banco?.sucursal || '',
    'Monto Cargo ($)': m.movimiento_banco?.monto_cargo || 0,
    'Alerta Duplicado Banco': m.movimiento_banco?.etiqueta_duplicado || 'Único',
    'Línea ERP': m.folio?.orden_linea || '',
    'Folio ERP': m.folio ? `#${m.folio.numero_folio}` : '',
    'Fecha Docto ERP': m.folio?.fecha_docto || '',
    'Proveedor ERP': m.folio?.proveedor || '',
    'RUT Proveedor': m.folio?.rut_proveedor || '',
    'Monto Total Folio ($)': m.folio?.monto_total_folio || 0,
    'Alerta Duplicado ERP': m.folio?.etiqueta_duplicado || 'Único',
    'Monto Aplicado ($)': m.monto_aplicado,
    'Ajuste Redondeo ($)': m.diferencia_ajuste,
    'Método Conciliación': m.metodo_match,
    'Nivel Confianza': m.confianza,
    'Observación': m.observacion || '',
    'Estado': m.confirmado ? 'CONFIRMADO' : 'SUGERIDO'
  }));
  const wsMatches = XLSX.utils.json_to_sheet(matchRows);
  XLSX.utils.book_append_sheet(wb, wsMatches, 'MATCH CHECK');

  // -------------------------------------------------------------
  // HOJA 3: HUÉRFANOS BANCO (CARGOS SIN FOLIO)
  // -------------------------------------------------------------
  const huerfanosBancoRows = resultado.huerfanos_banco.map((h) => ({
    'Línea Excel': h.orden_linea,
    'Fecha': h.fecha_movimiento,
    'Glosa Original': h.glosa_original,
    'Destinatario / Beneficiario': h.destinatario_extraido,
    'N° de Documento': h.numero_documento || 'S/N',
    'Sucursal': h.sucursal || '',
    'Monto Cargo ($)': h.monto_cargo,
    'Saldo No Conciliado ($)': h.saldo_por_conciliar,
    'Control Duplicado': h.etiqueta_duplicado || 'Registro Único'
  }));
  const wsHuerfanosBanco = XLSX.utils.json_to_sheet(huerfanosBancoRows);
  XLSX.utils.book_append_sheet(wb, wsHuerfanosBanco, 'HUÉRFANOS BANCO');

  // -------------------------------------------------------------
  // HOJA 4: HUÉRFANOS ERP (FOLIOS SIN PAGO COMPROBADO)
  // -------------------------------------------------------------
  const huerfanosErpRows = resultado.huerfanos_erp.map((f) => ({
    'Línea Excel': f.orden_linea,
    'N° Folio': f.numero_folio,
    'Fecha Docto': f.fecha_docto,
    'Proveedor': f.proveedor,
    'RUT Proveedor': f.rut_proveedor || '',
    'Descripción': f.descripcion,
    'Monto Total ($)': f.monto_total_folio,
    'Monto Conciliado ($)': f.monto_conciliado,
    'Saldo Pendiente ($)': f.saldo_pendiente,
    'Cuotas': f.cantidad_cuotas,
    'Meses Gasto Común': f.meses_involucrados.join(', '),
    'Control Duplicado': f.etiqueta_duplicado || 'Registro Único',
    'Estado': f.estado
  }));
  const wsHuerfanosErp = XLSX.utils.json_to_sheet(huerfanosErpRows);
  XLSX.utils.book_append_sheet(wb, wsHuerfanosErp, 'HUÉRFANOS ERP');

  // -------------------------------------------------------------
  // HOJA 5: DUPLICADOS DETECTADOS (BANCO Y ERP)
  // -------------------------------------------------------------
  const duplicadosRows = [
    ...resultado.duplicados_banco.map((b) => ({
      'Origen': 'CARTOLA BANCARIA',
      'Línea Excel': b.orden_linea,
      'Repetición': b.etiqueta_duplicado || `Duplicado (${b.indice_duplicado} de ${b.total_duplicados})`,
      'Fecha': b.fecha_movimiento,
      'Folio / N° Documento': b.numero_documento || 'S/N',
      'Proveedor / Glosa': b.glosa_original,
      'Monto ($)': b.monto_cargo > 0 ? b.monto_cargo : b.monto_abono,
      'Estado Conciliación': b.estado
    })),
    ...resultado.duplicados_erp.map((f) => ({
      'Origen': 'EGRESOS ERP',
      'Línea Excel': f.orden_linea,
      'Repetición': f.etiqueta_duplicado || `Duplicado (${f.indice_duplicado} de ${f.total_duplicados})`,
      'Fecha': f.fecha_docto,
      'Folio / N° Documento': `#${f.numero_folio}`,
      'Proveedor / Glosa': `${f.proveedor} - ${f.descripcion}`,
      'Monto ($)': f.monto_total_folio,
      'Estado Conciliación': f.estado
    }))
  ];
  const wsDuplicados = XLSX.utils.json_to_sheet(duplicadosRows);
  XLSX.utils.book_append_sheet(wb, wsDuplicados, 'DUPLICADOS DETECTADOS');

  // -------------------------------------------------------------
  // HOJA 6: EXCEPCIONES BANCARIAS Y ABONOS (0% PÉRDIDA)
  // -------------------------------------------------------------
  const otrosMovimientosRows = [
    ...resultado.excepciones_banco.map((e) => ({
      'Línea Excel': e.orden_linea,
      'Fecha': e.fecha_movimiento,
      'Glosa Original': e.glosa_original,
      'N° Documento': e.numero_documento || '',
      'Sucursal': e.sucursal || '',
      'Monto Cargo ($)': e.monto_cargo,
      'Monto Abono ($)': e.monto_abono,
      'Clasificación': e.motivo_excepcion || 'Excepción Contable',
      'Control Duplicado': e.etiqueta_duplicado || 'Único'
    })),
    ...resultado.abonos_banco.map((a) => ({
      'Línea Excel': a.orden_linea,
      'Fecha': a.fecha_movimiento,
      'Glosa Original': a.glosa_original,
      'N° Documento': a.numero_documento || '',
      'Sucursal': a.sucursal || '',
      'Monto Cargo ($)': a.monto_cargo,
      'Monto Abono ($)': a.monto_abono,
      'Clasificación': 'Abono / Ingreso en Cuenta',
      'Control Duplicado': a.etiqueta_duplicado || 'Único'
    }))
  ];
  const wsExcepciones = XLSX.utils.json_to_sheet(otrosMovimientosRows);
  XLSX.utils.book_append_sheet(wb, wsExcepciones, 'EXCEPCIONES & ABONOS');

  XLSX.writeFile(wb, nombreArchivo);
}
