// ==========================================
// CANONICAL DATA MODEL FOR CONCILIATION
// ==========================================

export type EstadoConciliacion =
  | 'PENDIENTE'
  | 'PARCIAL'
  | 'CONCILIADO'
  | 'EXCEPCION_BANCARIA'
  | 'ABONO_INGRESO';

export type MetodoMatch =
  | 'AUTO_FOLIO_DOCUMENTO'
  | 'AUTO_RUT_EXACTO'
  | 'AUTO_EXACTO_1A1'
  | 'AUTO_CUOTAS_PRORRATEADAS'
  | 'AUTO_SUMA_FOLIOS_1AN'
  | 'AUTO_PAGO_MULTIPLE_NA1'
  | 'AUTO_MONTO_FECHA_CERCANA'
  | 'AUTO_REEMBOLSO_SUGERIDO'
  | 'AUTO_AJUSTE_REDONDEO'
  | 'MANUAL';

export interface MovimientoBanco {
  id: string;
  orden_linea: number; // Línea exacta en el Excel
  fecha_movimiento: string; // YYYY-MM-DD
  glosa_original: string;
  destinatario_extraido: string;
  destinatario_normalizado: string;
  rut_extraido?: string;
  numero_documento?: string;
  sucursal?: string;
  cargo_abono_original?: string;
  monto_cargo: number;
  monto_abono: number;
  saldo_contable: number;
  monto_conciliado: number;
  saldo_por_conciliar: number;
  estado: EstadoConciliacion;
  es_excepcion: boolean;
  motivo_excepcion?: string;
  // Control de Duplicados (1, 2, 3... de N veces)
  es_duplicado: boolean;
  indice_duplicado: number; // 1, 2, 3...
  total_duplicados: number; // Total de veces que se repite este registro
  etiqueta_duplicado?: string; // ej: "Duplicado (2 de 3)"
  hash_unico: string;
  fila_original?: Record<string, any>;
}

export interface EgresoErpCuota {
  id: string;
  orden_linea: number; // Línea exacta en el Excel
  folio_id: string;
  numero_folio: number;
  folio_texto: string; // Texto original del folio (ej: "917", "Cartola", "F29 8246498166")
  fecha_docto: string; // YYYY-MM-DD
  mes_gasto_comun: string; // YYYY-MM
  monto_cuota: number;
  categoria: string;
  fondo_cargo: string;
  descripcion: string;
  proveedor: string;
  rut_proveedor?: string;
  tipo_documento?: string;
  // Control de Duplicados en filas de Excel
  es_duplicado: boolean;
  indice_duplicado: number;
  total_duplicados: number;
  etiqueta_duplicado?: string;
  fila_original?: Record<string, any>;
}

export interface EgresoErpFolio {
  id: string;
  orden_linea: number;
  numero_folio: number;
  folio_texto: string;
  proveedor: string;
  proveedor_normalizado: string;
  rut_proveedor?: string;
  categoria?: string;
  tipo_documento?: string;
  descripcion: string;
  fecha_docto: string; // YYYY-MM-DD
  monto_total_folio: number;
  monto_conciliado: number;
  saldo_pendiente: number;
  cantidad_cuotas: number;
  cuotas: EgresoErpCuota[];
  estado: EstadoConciliacion;
  meses_involucrados: string[];
  // Control de Duplicados
  es_duplicado: boolean;
  indice_duplicado: number;
  total_duplicados: number;
  etiqueta_duplicado?: string;
}

export interface ConciliacionMatch {
  id: string;
  movimiento_banco_id: string;
  movimiento_banco?: MovimientoBanco;
  folio_id: string;
  folio?: EgresoErpFolio;
  monto_aplicado: number;
  diferencia_ajuste: number; // Diferencia exacta en pesos si hubo ajuste por redondeo
  metodo_match: MetodoMatch;
  confianza: 'ALTA' | 'MEDIA' | 'BAJA';
  observacion?: string;
  confirmado: boolean;
  creado_el: string;
}

export interface ResumenMensualCuadratura {
  mes: string;
  total_cargos_banco: number;
  total_abonos_banco: number;
  total_egresos_erp: number;
  total_conciliado: number;
  diferencia_neta: number;
  desfase_temporal_estimado: number;
  partidas_huerfanas_banco_monto: number;
  partidas_huerfanas_erp_monto: number;
  duplicados_banco_cantidad: number;
  duplicados_erp_cantidad: number;
  cuadra_perfecto: boolean;
}

export interface ResultadoPipelineConciliacion {
  movimientos_banco: MovimientoBanco[];
  folios_erp: EgresoErpFolio[];
  matches: ConciliacionMatch[];
  resumen_mensual: ResumenMensualCuadratura[];
  huerfanos_banco: MovimientoBanco[];
  huerfanos_erp: EgresoErpFolio[];
  excepciones_banco: MovimientoBanco[];
  abonos_banco: MovimientoBanco[];
  duplicados_banco: MovimientoBanco[];
  duplicados_erp: EgresoErpFolio[];
}

export interface ValidacionIntegridadCartola {
  totalMovimientos: number;
  totalCargos: number;
  totalAbonos: number;
  cantidadCargos: number;
  cantidadAbonos: number;
  cantidadDuplicados: number;
  saldoInicial: number;
  saldoFinal: number;
  saldoFinalCalculado: number;
  esConsistente: boolean;
  discrepanciaSaldos: number;
  alertas: string[];
}
