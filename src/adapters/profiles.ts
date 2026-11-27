// ============================================================================
// PERFILES DE ORIGEN OFICIALES (LECTURA SELECTIVA DE COLUMNAS CON ALIAS)
// ============================================================================

export interface ColumnAliasesBanco {
  monto: string[];
  glosa: string[];
  fecha: string[];
  documento: string[];
  sucursal: string[];
  cargoAbono: string[];
  abonoSeparado: string[];
  saldo: string[];
}

export interface ColumnAliasesErp {
  categoria: string[];
  folio: string[];
  mes: string[];
  fechaEmision?: string[];
  monto: string[];
  descripcion: string[];
  proveedor: string[];
  rutProveedor: string[];
  fondo: string[];
  tipoDocumento?: string[];
}

export interface PerfilOrigen {
  id: string;
  tipo: 'BANCO' | 'ERP';
  nombre: string;
  descripcion: string;
  filasMaxEscaneo: number;
  aliasesBanco?: ColumnAliasesBanco;
  aliasesErp?: ColumnAliasesErp;
}

export const PERFILES_ORIGEN: Record<string, PerfilOrigen> = {
  CARTOLA_BANCARIA: {
    id: 'CARTOLA_BANCARIA',
    tipo: 'BANCO',
    nombre: 'Cartola Bancaria',
    descripcion: 'Extrae solo MONTO, DESCRIPCIÓN MOVIMIENTO, FECHA, N° DOCUMENTO, SUCURSAL, CARGO/ABONO e ignora el resto',
    filasMaxEscaneo: 25,
    aliasesBanco: {
      monto: ['MONTO', 'CHEQUES Y OTROS CARGOS', 'CHEQUE O CARGO', 'MONTO CARGO', 'CARGO', 'CARGOS', 'CARGO ($)', 'IMPORTE'],
      glosa: ['DESCRIPCION MOVIMIENTO', 'DESCRIPCION', 'DETALLE MOVIMIENTO', 'DETALLE', 'GLOSA', 'GLOSA MOVIMIENTO', 'CONCEPTO'],
      fecha: ['FECHA', 'FECHA MOVIMIENTO', 'FECHA OPERACION', 'FECHA CONTABLE', 'FECHA DOCTO'],
      documento: ['N° DOCUMENTO', 'N° DE DOCUMENTO', 'NUMERO DOCUMENTO', 'DOCTO. NRO.', 'DOCTO NRO', 'NRO DOCUMENTO', 'DOCUMENTO', 'NRO. CHEQUE/REF.'],
      sucursal: ['SUCURSAL', 'OFICINA', 'CANAL', 'SUCURSAL/OFICINA'],
      cargoAbono: ['CARGO/ABONO', 'CARGO / ABONO', 'TIPO MOVIMIENTO', 'C/A', 'TIPO'],
      abonoSeparado: ['DEPOSITOS Y OTROS ABONOS', 'DEPOSITO O ABONO', 'MONTO ABONO', 'ABONO', 'ABONOS', 'ABONO ($)'],
      saldo: ['SALDO', 'SALDO CONTABLE', 'SALDO DIARIO', 'SALDO ($)']
    }
  },
  COMUNIDAD_FELIZ: {
    id: 'COMUNIDAD_FELIZ',
    tipo: 'ERP',
    nombre: 'Egresos / Registro de Compras',
    descripcion: 'Extrae solo Categoría, Folio, Mes/Fecha, Monto, Descripción, Proveedor, Con cargo a e ignora el resto',
    filasMaxEscaneo: 25,
    aliasesErp: {
      categoria: ['CATEGORIA', 'ITEM', 'CUENTA', 'CLASIFICACION', 'TIPO COMPRA'],
      folio: ['FOLIO', 'N° FOLIO', 'NUMERO FOLIO', 'NRO FOLIO', 'N° DOC', 'NRO DOC'],
      mes: ['MES', 'PERIODO', 'MES GASTO', 'FECHA DOCTO', 'FECHA DOCUMENTO', 'FECHA', 'FECHA RECEPCION'],
      fechaEmision: ['FECHA EMISION', 'FECHA DOCTO', 'FECHA DOCUMENTO', 'FECHA', 'FECHA RECEPCION'],
      monto: ['MONTO', 'MONTO TOTAL', 'TOTAL', 'MONTO GASTO', 'VALOR TOTAL', 'MONTO BRUTO'],
      descripcion: [
        'DESCRIPCION',
        'CONCEPTO / PERIODO',
        'CONCEPTO/PERIODO',
        'CONCEPTO',
        'DETALLE',
        'GLOSA',
        'DETALLE DEL GASTO',
        'COMENTARIO'
      ],
      proveedor: ['PROVEEDOR', 'RAZON SOCIAL', 'NOMBRE PROVEEDOR', 'BENEFICIARIO', 'EMISOR'],
      rutProveedor: ['RUT PROVEEDOR', 'RUT', 'RUT EMISOR'],
      fondo: ['CON CARGO A', 'CARGO A', 'FONDO', 'FONDO CARGO', 'CENTRO DE COSTO'],
      tipoDocumento: ['TIPO DE DOCUMENTO', 'TIPO DOC', 'TIPO DOCUMENTO']
    }
  }
};
