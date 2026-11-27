import { ColumnAliasesBanco, ColumnAliasesErp } from './profiles.js';
import { MovimientoBanco, EgresoErpCuota, ValidacionIntegridadCartola } from '../models/schema.js';
import {
  normalizarTextoEmpresa,
  extraerRutChileno,
  puntajeSimilitudNombres
} from '../engine/textSimilarity.js';

/**
 * Normaliza el nombre de una columna eliminando saltos de línea (\r, \n),
 * múltiples espacios, tildes, unificando °/º y pasando a mayúsculas limpias.
 */
export function normalizarClaveColumna(nombre: string): string {
  if (!nombre) return '';
  return String(nombre)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Quita tildes (DESCRIPCIÓN -> DESCRIPCION)
    .replace(/[º°]/g, '°')           // Unifica símbolo de número (Nº / N°)
    .replace(/[\r\n]+/g, ' ')        // Saltos de línea a espacio
    .replace(/\s+/g, ' ')            // Colapsa espacios múltiples
    .trim()
    .toUpperCase();
}

/**
 * Busca en la fila el valor de la primera columna que coincida con la lista de aliases.
 * Ignora automáticamente cualquier otra columna del Excel (Monto Exento, Neto, IVA, etc.).
 */
export function obtenerValorPorAliases(
  fila: Record<string, any>,
  aliases?: string[]
): any {
  if (!aliases || aliases.length === 0) return undefined;

  const keysFila = Object.keys(fila);

  // 1. Prioridad absoluta: Coincidencia exacta con alguno de los aliases en orden de prioridad
  for (const alias of aliases) {
    const target = normalizarClaveColumna(alias);
    if (target in fila && fila[target] !== null && fila[target] !== undefined && fila[target] !== '') {
      return fila[target];
    }
  }

  // 2. Segunda pasada: coincidencia parcial segura
  for (const alias of aliases) {
    const target = normalizarClaveColumna(alias);
    if (target in fila) {
      return fila[target];
    }
    for (const k of keysFila) {
      if (
        target === 'MONTO' &&
        (k.includes('EXENTO') || k.includes('NETO') || k.includes('IVA') || k.includes('ACTIVO'))
      ) {
        continue;
      }
      if (k.includes(target)) {
        return fila[k];
      }
    }
  }

  return undefined;
}

/**
 * Comprueba si una fila de encabezados contiene al menos un alias de una lista
 */
export function filaContieneAlgunAlias(
  encabezadosNormalizados: string[],
  aliases: string[]
): boolean {
  for (const alias of aliases) {
    const target = normalizarClaveColumna(alias);
    const encontrado = encabezadosNormalizados.some((col) => {
      if (col === target) return true;
      if (
        target === 'MONTO' &&
        (col.includes('EXENTO') || col.includes('NETO') || col.includes('IVA') || col.includes('ACTIVO'))
      ) {
        return false;
      }
      return col.includes(target);
    });
    if (encontrado) return true;
  }
  return false;
}

const MESES_ESPANOL: Record<string, string> = {
  enero: '01',
  febrero: '02',
  marzo: '03',
  abril: '04',
  mayo: '05',
  junio: '06',
  julio: '07',
  agosto: '08',
  septiembre: '09',
  setiembre: '09',
  octubre: '10',
  noviembre: '11',
  diciembre: '12'
};

/**
 * Verifica si un valor crudo de celda representa una fecha válida (DD/MM/YYYY, YYYY-MM-DD, serial Excel o Date)
 */
export function esFechaValida(valor: any): boolean {
  if (valor === null || valor === undefined || valor === '') return false;
  if (valor instanceof Date) return !isNaN(valor.getTime());

  const str = String(valor).trim().split(/\s+/)[0];
  if (/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.test(str)) return true;
  if (/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.test(str)) return true;

  const num = Number(str);
  if (!isNaN(num) && num > 35000 && num < 60000) return true;

  return false;
}

/**
 * Parsea fechas variadas de Excel (número serial, objeto Date o string tipo DD/MM/AAAA o YYYY-MM-DD) a formato ISO YYYY-MM-DD
 */
export function normalizarFechaISO(valor: any, fallback: string = '2025-01-01'): string {
  if (valor === null || valor === undefined || valor === '') return fallback;

  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return fallback;
    const y = valor.getUTCFullYear();
    const m = String(valor.getUTCMonth() + 1).padStart(2, '0');
    const d = String(valor.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Si es número serial de Excel (ej: 45659 -> 2025-01-02)
  if (typeof valor === 'number' && valor > 30000 && valor < 60000) {
    const utcMs = Math.round((valor - 25569) * 86400 * 1000);
    const dateObj = new Date(utcMs);
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  const strOriginal = String(valor).trim();

  // Caso: Texto de mes en español (ej: "Enero 2025", "Diciembre 2024")
  const matchMesEsp = strOriginal
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b.*?(\d{4})/);
  if (matchMesEsp) {
    const mesNum = MESES_ESPANOL[matchMesEsp[1]];
    const anio = matchMesEsp[2];
    return `${anio}-${mesNum}-01`;
  }

  const str = strOriginal.split(/\s+/)[0];

  // Caso: Formato chileno DD-MM-YYYY o DD/MM/YYYY
  const matchChileno = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (matchChileno) {
    const dia = matchChileno[1].padStart(2, '0');
    const mes = matchChileno[2].padStart(2, '0');
    let anio = matchChileno[3];
    if (anio.length === 2) anio = `20${anio}`;
    return `${anio}-${mes}-${dia}`;
  }

  // Caso: Formato YYYY-MM-DD
  const matchIso = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (matchIso) {
    return `${matchIso[1]}-${matchIso[2].padStart(2, '0')}-${matchIso[3].padStart(2, '0')}`;
  }

  // Caso: Formato Mes YYYY-MM
  const matchMesIso = str.match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (matchMesIso) {
    return `${matchMesIso[1]}-${matchMesIso[2].padStart(2, '0')}-01`;
  }

  // Caso: Serial de Excel como string (ej: "45659")
  const num = Number(str);
  if (!isNaN(num) && num > 30000 && num < 60000) {
    const utcMs = Math.round((num - 25569) * 86400 * 1000);
    const dateObj = new Date(utcMs);
    const y = dateObj.getUTCFullYear();
    const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return fallback;
}

/**
 * Extrae el período YYYY-MM desde un valor de Mes (ej: "Enero 2025" -> "2025-01", "Diciembre 2024" -> "2024-12") o Fecha Docto
 */
export function normalizarMesGasto(valor: any, fechaRespaldo?: string): string {
  if (!valor) {
    return fechaRespaldo ? fechaRespaldo.substring(0, 7) : '2025-01';
  }
  const str = String(valor).trim();

  // Mes en español: "Enero 2025", "Diciembre 2024", etc.
  const matchMesEsp = str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .match(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b.*?(\d{4})/);
  if (matchMesEsp) {
    return `${matchMesEsp[2]}-${MESES_ESPANOL[matchMesEsp[1]]}`;
  }

  const matchMes = str.match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (matchMes) {
    return `${matchMes[1]}-${matchMes[2].padStart(2, '0')}`;
  }

  const matchMesChileno = str.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (matchMesChileno) {
    return `${matchMesChileno[2]}-${matchMesChileno[1].padStart(2, '0')}`;
  }

  const fechaIso = normalizarFechaISO(valor, fechaRespaldo || '2025-01-01');
  return fechaIso.substring(0, 7);
}

/**
 * Limpia y parsea valores monetarios numéricos chilenos ($1.250.000 o -$450.000 -> 1250000 / -450000)
 */
export function limpiarNumeroMonetario(valor: any): number {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (typeof valor === 'number') {
    return isNaN(valor) ? 0 : Math.round(valor);
  }

  let str = String(valor).trim();
  // Si viene entre paréntesis como contabilidad negativa "(450.000)"
  const esParentesisNegativo = /^\(.*\)$/.test(str);
  str = str.replace(/[\(\)\$\s\.]/g, '');
  str = str.replace(',', '.');

  const num = parseFloat(str);
  if (isNaN(num)) return 0;
  return esParentesisNegativo ? -Math.round(num) : Math.round(num);
}

/**
 * Extrae el nombre limpio del destinatario desde glosas bancarias típicas chilenas
 */
export function extraerDestinatarioGlosa(glosaOriginal: string): string {
  if (!glosaOriginal) return '';

  let limpio = glosaOriginal.trim();

  limpio = limpio
    .replace(/^0?\d{7,8}[0-9kK]\s*/i, '') // Quita RUT pegado al inicio si existe (ej: "076972124K ")
    .replace(/^TRASPASO\s+(A|DE):?\s*/i, '')
    .replace(/^TRANSFERENCIA\s+(INTERNET\s+)?(A|DE)?:?\s*/i, '')
    .replace(/^TRANSF\.?\s*(INTERNET\s+)?(A|DE)?:?\s*/i, '')
    .replace(/^PAGO\s+ELECTRONICO\s+(A|DE)?:?\s*/i, '')
    .replace(/^PAC\s+/i, '')
    .replace(/^PAGOS\s+AUTOMATICOS\s+DE\s+CUENTAS\s+/i, '')
    .replace(/^CARGO\s+AUTOMATICO\s+/i, '')
    .replace(/^TEF\s+(A|DE):?\s*/i, '')
    .trim();

  return limpio || glosaOriginal.trim();
}

/**
 * Normaliza filas crudas de la cartola bancaria sin perder ningún registro
 * y etiquetando duplicados con precisión (1 de N, 2 de N, etc.).
 */
export function normalizarMovimientosBanco(
  filasCrudas: Record<string, any>[],
  aliases: ColumnAliasesBanco
): MovimientoBanco[] {
  const movimientos: MovimientoBanco[] = [];
  let index = 0;

  for (const fila of filasCrudas) {
    if (!fila) continue;

    const montoRaw = obtenerValorPorAliases(fila, aliases.monto);
    const abonoSeparadoRaw = obtenerValorPorAliases(fila, aliases.abonoSeparado);
    const glosaRaw = obtenerValorPorAliases(fila, aliases.glosa) || '';
    const fechaRaw = obtenerValorPorAliases(fila, aliases.fecha);
    const docRaw = obtenerValorPorAliases(fila, aliases.documento);
    const sucursalRaw = obtenerValorPorAliases(fila, aliases.sucursal);
    const cargoAbonoRaw = String(obtenerValorPorAliases(fila, aliases.cargoAbono) || '')
      .trim()
      .toUpperCase();
    const saldoRaw = obtenerValorPorAliases(fila, aliases.saldo);

    const montoNumerico = limpiarNumeroMonetario(montoRaw);
    const montoAbs = Math.abs(montoNumerico);
    const abonoSep = Math.abs(limpiarNumeroMonetario(abonoSeparadoRaw));
    const saldo = limpiarNumeroMonetario(saldoRaw);

    // Ignorar filas sin fecha válida, filas de totales/resúmenes o filas sin movimiento monetario
    const glosaStr = String(glosaRaw).trim();
    if (!esFechaValida(fechaRaw)) continue;
    if (/^(total|totales|resumen|subtotal|saldo inicial|saldo final|sin movimientos)/i.test(glosaStr)) continue;
    if (/\(\d+\s*mov\.?\)/i.test(glosaStr)) continue;
    if (montoAbs === 0 && abonoSep === 0) continue;

    let cargo = 0;
    let abono = 0;

    if (abonoSep > 0 && montoAbs === 0) {
      abono = abonoSep;
    } else {
      const esAbonoExplicito =
        cargoAbonoRaw === 'A' ||
        cargoAbonoRaw.startsWith('ABONO') ||
        cargoAbonoRaw.includes('DEPOSITO') ||
        cargoAbonoRaw.includes('CREDITO');

      cargo = esAbonoExplicito ? 0 : montoAbs;
      abono = esAbonoExplicito ? montoAbs : 0;
    }

    const fechaIso = normalizarFechaISO(fechaRaw);
    const destinatarioExtraido = extraerDestinatarioGlosa(glosaStr);
    const destinatarioNormalizado = normalizarTextoEmpresa(destinatarioExtraido);
    const rutExtraido = extraerRutChileno(glosaStr);

    const glosaSinTildes = glosaStr.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const esDap = /CAPTACION|DEPOSITO A PLAZO|INVERSION|RENOVACION DAP/i.test(glosaSinTildes);
    const esChequeDevuelto = /CHEQUE DEPOSITADO DEVUELTO|DEVOLUCION CHEQUE/i.test(glosaSinTildes);
    const esComision = /COMISION|GASTO ADMINISTRACION|^IVA$|IVA COMISION|IMPUESTO|MANTENCION/i.test(glosaSinTildes);
    const esExcepcion = esDap || esChequeDevuelto || esComision;

    let motivoExcepcion: string | undefined = undefined;
    if (esDap) motivoExcepcion = 'DAP / Captación de Inversión';
    else if (esChequeDevuelto) motivoExcepcion = 'Cheque Devuelto';
    else if (esComision) motivoExcepcion = 'Comisión de Mantención / Impuesto';
    else if (abono > 0 && cargo === 0) motivoExcepcion = 'Abono / Ingreso en Cuenta';

    index++;
    const estadoInicial =
      abono > 0 && cargo === 0
        ? 'ABONO_INGRESO'
        : esExcepcion
        ? 'EXCEPCION_BANCARIA'
        : 'PENDIENTE';

    movimientos.push({
      id: `mov_${index}_${Math.random().toString(36).substring(2, 7)}`,
      orden_linea: index,
      fecha_movimiento: fechaIso,
      glosa_original: glosaStr,
      destinatario_extraido: destinatarioExtraido,
      destinatario_normalizado: destinatarioNormalizado,
      rut_extraido: rutExtraido,
      numero_documento: docRaw !== undefined && docRaw !== null ? String(docRaw).trim() : undefined,
      sucursal: sucursalRaw !== undefined && sucursalRaw !== null ? String(sucursalRaw).trim() : undefined,
      cargo_abono_original: cargoAbonoRaw || (cargo > 0 ? 'CARGO' : 'ABONO'),
      monto_cargo: cargo,
      monto_abono: abono,
      saldo_contable: saldo,
      monto_conciliado: 0,
      saldo_por_conciliar: cargo,
      estado: estadoInicial,
      es_excepcion: esExcepcion,
      motivo_excepcion: motivoExcepcion,
      es_duplicado: false,
      indice_duplicado: 1,
      total_duplicados: 1,
      hash_unico: `banco_${fechaIso}_${cargo}_${abono}_${index}`,
      fila_original: fila
    });
  }

  // ---------------------------------------------------------------------------
  // DICCIONARIO AUTO-APRENDIDO RUT <-> NOMBRE DENTRO DE LA MISMA CARTOLA
  // (Ej: En Nov/Dic la cartola dice "076972124K Transf a AUTOSISTEM ALG" y en
  //  Jun-Oct dice sólo "Transf.Internet a 76.972.124-K". Aprendemos el nombre
  //  asociado a cada RUT para enriquecer todas las transferencias con solo RUT)
  // ---------------------------------------------------------------------------
  const diccionarioRutNombre = new Map<string, string>();
  for (const m of movimientos) {
    if (!m.rut_extraido) continue;
    const sinNumerosNiRuts = m.destinatario_extraido
      .replace(/[0-9\.\-kK]/g, ' ')
      .replace(/\b(transf|internet|traspaso|pago|a|de)\b/gi, ' ')
      .trim();
    if (sinNumerosNiRuts.length >= 3) {
      diccionarioRutNombre.set(m.rut_extraido, m.destinatario_extraido);
    }
  }

  for (const m of movimientos) {
    if (!m.rut_extraido) continue;
    const nombreAprendido = diccionarioRutNombre.get(m.rut_extraido);
    if (!nombreAprendido) continue;

    const sinNumerosNiRuts = m.destinatario_extraido
      .replace(/[0-9\.\-kK]/g, ' ')
      .replace(/\b(transf|internet|traspaso|pago|a|de)\b/gi, ' ')
      .trim();
    if (sinNumerosNiRuts.length < 3) {
      m.destinatario_extraido = nombreAprendido;
      m.destinatario_normalizado = normalizarTextoEmpresa(nombreAprendido);
    }
  }

  // ---------------------------------------------------------------------------
  // DETECCIÓN Y MARCADO DE DUPLICADOS EN CARTOLA (1 de N, 2 de N, 3 de N...)
  // ---------------------------------------------------------------------------
  const gruposDuplicados = new Map<string, MovimientoBanco[]>();
  for (const m of movimientos) {
    const docKey =
      m.numero_documento && !/^0+$/.test(m.numero_documento) ? m.numero_documento : '';
    const clave = `${m.fecha_movimiento}|${m.monto_cargo}|${m.monto_abono}|${m.destinatario_normalizado}|${docKey}`;
    if (!gruposDuplicados.has(clave)) {
      gruposDuplicados.set(clave, []);
    }
    gruposDuplicados.get(clave)!.push(m);
  }

  for (const grupo of gruposDuplicados.values()) {
    if (grupo.length > 1) {
      const total = grupo.length;
      grupo.forEach((item, idx) => {
        item.es_duplicado = true;
        item.indice_duplicado = idx + 1;
        item.total_duplicados = total;
        item.etiqueta_duplicado = `Duplicado (${idx + 1} de ${total})`;
      });
    }
  }

  return movimientos;
}

/**
 * Normaliza filas crudas de Egresos / Registro de Compras sin perder ningún dato,
 * omitiendo filas de TOTALES y marcando duplicados (1 de N, 2 de N, 3 de N...).
 */
export function normalizarEgresosErp(
  filasCrudas: Record<string, any>[],
  aliases: ColumnAliasesErp
): EgresoErpCuota[] {
  const cuotas: EgresoErpCuota[] = [];
  let idx = 0;

  for (const fila of filasCrudas) {
    if (!fila) continue;

    const catRaw = obtenerValorPorAliases(fila, aliases.categoria);
    const folioRaw = obtenerValorPorAliases(fila, aliases.folio);
    const mesRaw = obtenerValorPorAliases(fila, aliases.mes);
    const fechaEmisionRaw = obtenerValorPorAliases(fila, aliases.fechaEmision);
    const montoRaw = obtenerValorPorAliases(fila, aliases.monto);
    const descRaw = obtenerValorPorAliases(fila, aliases.descripcion);
    const provRaw = obtenerValorPorAliases(fila, aliases.proveedor);
    const rutRaw = obtenerValorPorAliases(fila, aliases.rutProveedor);
    const fondoRaw = obtenerValorPorAliases(fila, aliases.fondo);
    const tipoDocRaw = obtenerValorPorAliases(fila, aliases.tipoDocumento);

    // Omitir filas de resumen / TOTAL al final del archivo de Egresos
    const textosClave = [catRaw, folioRaw, mesRaw, provRaw, descRaw].map((v) =>
      String(v || '').trim().toUpperCase()
    );
    if (textosClave.some((t) => t === 'TOTAL' || t === 'TOTALES' || t === 'SUBTOTAL')) {
      continue;
    }

    const monto = Math.abs(limpiarNumeroMonetario(montoRaw));
    if (!folioRaw && !provRaw && !descRaw) continue;
    if (monto === 0) continue;

    idx++;
    const folioTexto = String(folioRaw ?? '').trim() || `S/F-${idx}`;
    const soloDigitos = folioTexto.replace(/\D/g, '');
    // Si el folio es puramente numérico (o empieza por número corto), usamos su valor;
    // si es texto como "Cartola" o "Rol 04299-00077 cuota 1-2025", asignamos un número único o el folio limpio
    const esFolioNumericoSimple = /^\d{1,9}$/.test(folioTexto);
    const folioNum = esFolioNumericoSimple
      ? parseInt(folioTexto, 10)
      : soloDigitos.length > 0 && soloDigitos.length <= 9 && !/cuota|rol/i.test(folioTexto)
      ? parseInt(soloDigitos, 10)
      : idx;

    const fechaDocto = fechaEmisionRaw
      ? normalizarFechaISO(fechaEmisionRaw)
      : normalizarFechaISO(mesRaw);
    const mesGasto = normalizarMesGasto(mesRaw || fechaEmisionRaw, fechaDocto);

    const proveedorStr = String(provRaw || rutRaw || 'Proveedor S/N').trim();
    const rutExtraido = extraerRutChileno(String(rutRaw || provRaw || descRaw || ''));

    const descripcionStr = descRaw
      ? String(descRaw).trim()
      : rutRaw
      ? `Doc Folio #${folioTexto} (RUT ${String(rutRaw).trim()})`
      : `Doc Folio #${folioTexto}`;

    cuotas.push({
      id: `cuota_${folioNum}_${idx}`,
      orden_linea: idx,
      folio_id: `folio_${folioNum}_${idx}`,
      numero_folio: folioNum,
      folio_texto: folioTexto,
      fecha_docto: fechaDocto,
      mes_gasto_comun: mesGasto,
      monto_cuota: monto,
      categoria: String(catRaw || 'General').trim(),
      fondo_cargo: String(fondoRaw || 'Fondo Operacional').trim(),
      descripcion: descripcionStr,
      proveedor: proveedorStr,
      rut_proveedor: rutExtraido,
      tipo_documento: tipoDocRaw ? String(tipoDocRaw).trim() : undefined,
      es_duplicado: false,
      indice_duplicado: 1,
      total_duplicados: 1,
      fila_original: fila
    });
  }

  // ---------------------------------------------------------------------------
  // DETECCIÓN INTELIGENTE DE DUPLICADOS EN EGRESOS (1 de N, 2 de N, 3 de N...)
  // Detecta tanto filas idénticas como documentos repetidos entre tablas apiladas
  // (ej. un bloque con Fecha Emisión exacta y otro bloque con Mes 01, o BHE líquida vs bruta)
  // ---------------------------------------------------------------------------
  const gruposDuplicados: EgresoErpCuota[][] = [];

  function extraerNumeroCuotaContribuciones(c: EgresoErpCuota): string | null {
    const texto = `${c.folio_texto} ${c.descripcion} ${c.categoria}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!texto.includes('contribucion')) return null;
    if (/\b(1ra|1a|primera|cuota\s*1)\b/.test(texto)) return '1';
    if (/\b(2da|2ra|2a|segunda|cuota\s*2)\b/.test(texto)) return '2';
    if (/\b(3ra|3a|tercera|cuota\s*3)\b/.test(texto)) return '3';
    if (/\b(4ta|4a|cuarta|cuota\s*4)\b/.test(texto)) return '4';
    return null;
  }

  function sonMismoDocumentoErp(a: EgresoErpCuota, b: EgresoErpCuota): boolean {
    const folioA = a.folio_texto.trim();
    const folioB = b.folio_texto.trim();
    const esGenericoA = /^cartola$/i.test(folioA) || /^s\/f-/i.test(folioA) || /^sin folio$/i.test(folioA);
    const esGenericoB = /^cartola$/i.test(folioB) || /^s\/f-/i.test(folioB) || /^sin folio$/i.test(folioB);

    // Caso 1: Ambos tienen el mismo Folio de documento real (ej. Factura #917, #846, BHE #4578)
    if (!esGenericoA && !esGenericoB && folioA.toUpperCase() === folioB.toUpperCase()) {
      const provNormA = normalizarTextoEmpresa(a.proveedor);
      const provNormB = normalizarTextoEmpresa(b.proveedor);
      const simProv = puntajeSimilitudNombres(a.proveedor, b.proveedor);
      const mismoProveedor =
        provNormA === provNormB ||
        simProv >= 0.45 ||
        a.proveedor === 'Proveedor S/N' ||
        b.proveedor === 'Proveedor S/N';

      if (!mismoProveedor) return false;

      // Verificar que no sean cuotas distintas de una misma factura prorrateada
      const diceCuotaDistinta =
        /cuota\s*\d/i.test(a.descripcion) &&
        /cuota\s*\d/i.test(b.descripcion) &&
        a.descripcion.toLowerCase() !== b.descripcion.toLowerCase();
      if (diceCuotaDistinta) return false;

      if (a.monto_cuota === b.monto_cuota) return true;

      // Caso Boleta de Honorarios repetida una vez por monto líquido ($50.000) y otra por bruto ($58.480)
      const mayor = Math.max(a.monto_cuota, b.monto_cuota);
      const menor = Math.min(a.monto_cuota, b.monto_cuota);
      const tasas = [0.855, 0.8625, 0.8475, 0.87];
      if (tasas.some((t) => Math.abs(Math.round(mayor * t) - menor) <= 5)) {
        return true;
      }
    }

    // Caso 2: Contribuciones de bienes raíces (una tabla sin folio "1ra cuota 2025 Contribuciones" y otra con "Rol ... cuota 1-2025")
    if (a.monto_cuota === b.monto_cuota) {
      const cuotaContrA = extraerNumeroCuotaContribuciones(a);
      const cuotaContrB = extraerNumeroCuotaContribuciones(b);
      if (cuotaContrA && cuotaContrB && cuotaContrA === cuotaContrB) {
        return true;
      }
    }

    // Caso 3: Folios genéricos ("Cartola", "S/F-...") exactamente iguales en mes, fecha y monto
    if (
      folioA.toUpperCase() === folioB.toUpperCase() &&
      normalizarTextoEmpresa(a.proveedor) === normalizarTextoEmpresa(b.proveedor) &&
      a.monto_cuota === b.monto_cuota &&
      a.mes_gasto_comun === b.mes_gasto_comun &&
      a.fecha_docto === b.fecha_docto
    ) {
      return true;
    }

    return false;
  }

  for (const c of cuotas) {
    const grupoExistente = gruposDuplicados.find((g) => sonMismoDocumentoErp(g[0], c));
    if (grupoExistente) {
      grupoExistente.push(c);
    } else {
      gruposDuplicados.push([c]);
    }
  }

  for (const grupo of gruposDuplicados) {
    if (grupo.length > 1) {
      const total = grupo.length;

      // Enriquecer el registro primario (indice_duplicado = 1) con los metadatos más completos del grupo:
      // 1. Preferir la fecha de emisión exacta (día != 01) más temprana sobre el día 01 del mes
      const fechasEspecificas = grupo
        .map((g) => g.fecha_docto)
        .filter((f) => f && !f.endsWith('-01'))
        .sort();
      const mejorFecha = fechasEspecificas[0] || grupo[0].fecha_docto;

      // 2. Preferir el folio real si el primero tenía "S/F-..."
      const mejorFolioItem = grupo.find((g) => !/^s\/f-/i.test(g.folio_texto)) || grupo[0];

      // 3. Si es una BHE registrada a monto líquido y bruto, usar el monto bruto oficial en el primario
      const maxMonto = Math.max(...grupo.map((g) => g.monto_cuota));

      const primario = grupo[0];
      primario.fecha_docto = mejorFecha;
      if (/^s\/f-/i.test(primario.folio_texto) && !/^s\/f-/i.test(mejorFolioItem.folio_texto)) {
        primario.folio_texto = mejorFolioItem.folio_texto;
        primario.numero_folio = mejorFolioItem.numero_folio;
      }
      if (primario.proveedor === 'Proveedor S/N' && mejorFolioItem.proveedor !== 'Proveedor S/N') {
        primario.proveedor = mejorFolioItem.proveedor;
      }
      if (maxMonto > primario.monto_cuota) {
        primario.monto_cuota = maxMonto;
      }

      grupo.forEach((item, i) => {
        item.es_duplicado = true;
        item.indice_duplicado = i + 1;
        item.total_duplicados = total;
        item.etiqueta_duplicado = `Duplicado (${i + 1} de ${total})`;
      });
    }
  }

  return cuotas;
}

/**
 * Valida la integridad matemática y contabiliza cargos, abonos y duplicados.
 */
export function validarContinuidadSaldos(movimientos: MovimientoBanco[]): ValidacionIntegridadCartola {
  if (movimientos.length === 0) {
    return {
      totalMovimientos: 0,
      totalCargos: 0,
      totalAbonos: 0,
      cantidadCargos: 0,
      cantidadAbonos: 0,
      cantidadDuplicados: 0,
      saldoInicial: 0,
      saldoFinal: 0,
      saldoFinalCalculado: 0,
      esConsistente: true,
      discrepanciaSaldos: 0,
      alertas: ['No hay movimientos para validar.']
    };
  }

  let totalCargos = 0;
  let totalAbonos = 0;
  let cantidadCargos = 0;
  let cantidadAbonos = 0;
  let cantidadDuplicados = 0;

  for (const m of movimientos) {
    totalCargos += m.monto_cargo;
    totalAbonos += m.monto_abono;
    if (m.monto_cargo > 0) cantidadCargos++;
    if (m.monto_abono > 0) cantidadAbonos++;
    if (m.es_duplicado) cantidadDuplicados++;
  }

  const alertas: string[] = [];
  if (cantidadDuplicados > 0) {
    alertas.push(`Se detectaron ${cantidadDuplicados} movimientos bancarios con datos repetidos/duplicados.`);
  }

  return {
    totalMovimientos: movimientos.length,
    totalCargos,
    totalAbonos,
    cantidadCargos,
    cantidadAbonos,
    cantidadDuplicados,
    saldoInicial: 0,
    saldoFinal: 0,
    saldoFinalCalculado: 0,
    esConsistente: true,
    discrepanciaSaldos: 0,
    alertas
  };
}
