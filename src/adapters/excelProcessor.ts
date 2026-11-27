import * as XLSX from 'xlsx';
import { PERFILES_ORIGEN, PerfilOrigen } from './profiles.js';
import { MovimientoBanco, EgresoErpCuota, ValidacionIntegridadCartola } from '../models/schema.js';
import {
  normalizarMovimientosBanco,
  normalizarEgresosErp,
  validarContinuidadSaldos,
  normalizarClaveColumna,
  filaContieneAlgunAlias
} from './normalizers.js';

export interface ResultadoProcesamientoExcel {
  perfilDetectado: PerfilOrigen;
  filaEncabezadoIndex: number;
  totalFilasCrudas: number;
  tipo: 'BANCO' | 'ERP';
  movimientosBanco?: MovimientoBanco[];
  validacionSaldos?: ValidacionIntegridadCartola;
  cuotasErp?: EgresoErpCuota[];
}

/**
 * Lee el archivo Excel o CSV, busca en sus hojas la fila donde están las columnas clave,
 * extrae únicamente las columnas necesarias e ignora todas las demás columnas sobrantes.
 */
export async function procesarArchivoExcel(
  fileOrBuffer: File | ArrayBuffer | Uint8Array,
  perfilSeleccionado: string = 'AUTO'
): Promise<ResultadoProcesamientoExcel> {
  let arrayBuffer: ArrayBuffer;

  if (typeof File !== 'undefined' && fileOrBuffer instanceof File) {
    arrayBuffer = await fileOrBuffer.arrayBuffer();
  } else if (fileOrBuffer instanceof ArrayBuffer) {
    arrayBuffer = fileOrBuffer;
  } else {
    const u8 = fileOrBuffer as Uint8Array;
    arrayBuffer = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
  }

  const workbook = XLSX.read(arrayBuffer, {
    cellDates: false,
    cellNF: false,
    cellText: false
  });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('El archivo no contiene hojas de datos válidas.');
  }

  const perfilesAEvaluar =
    perfilSeleccionado !== 'AUTO' && PERFILES_ORIGEN[perfilSeleccionado]
      ? [PERFILES_ORIGEN[perfilSeleccionado]]
      : Object.values(PERFILES_ORIGEN);

  let filaEncabezadoIndex = -1;
  let perfilActivo: PerfilOrigen | null = null;
  let filasCrudasSeleccionadas: any[][] = [];

  // Escaneamos todas las hojas del libro buscando dónde están las columnas requeridas
  for (const sheetName of workbook.SheetNames) {
    const worksheet = workbook.Sheets[sheetName];
    if (!worksheet) continue;

    const filasHoja: any[][] = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      defval: '',
      blankrows: false,
      raw: true
    });

    if (filasHoja.length === 0) continue;

    for (let i = 0; i < Math.min(50, filasHoja.length); i++) {
      const filaNormalizada = (filasHoja[i] || []).map((celda: any) =>
        normalizarClaveColumna(String(celda ?? ''))
      );

      for (const perfil of perfilesAEvaluar) {
        if (perfil.tipo === 'BANCO' && perfil.aliasesBanco) {
          // Debe tener Fecha y Monto/Cargo, pero NO ser la subtabla final de "Saldos diarios" (SALDO | FECHA)
          const tieneFecha = filaContieneAlgunAlias(filaNormalizada, perfil.aliasesBanco.fecha);
          const tieneMonto = filaContieneAlgunAlias(filaNormalizada, perfil.aliasesBanco.monto);
          const esSaldosDiarios =
            filaNormalizada[0] === 'SALDO' && filaNormalizada[1] === 'FECHA' && !filaNormalizada[2];
          if (tieneFecha && tieneMonto && !esSaldosDiarios) {
            filaEncabezadoIndex = i;
            perfilActivo = perfil;
            filasCrudasSeleccionadas = filasHoja;
            break;
          }
        } else if (perfil.tipo === 'ERP' && perfil.aliasesErp) {
          // Basta con que la fila tenga Folio y Monto/Monto Total
          const tieneFolio = filaContieneAlgunAlias(filaNormalizada, perfil.aliasesErp.folio);
          const tieneMonto = filaContieneAlgunAlias(filaNormalizada, perfil.aliasesErp.monto);
          if (tieneFolio && tieneMonto) {
            filaEncabezadoIndex = i;
            perfilActivo = perfil;
            filasCrudasSeleccionadas = filasHoja;
            break;
          }
        }
      }
      if (perfilActivo) break;
    }
    if (perfilActivo) break;
  }

  if (!perfilActivo || filaEncabezadoIndex === -1) {
    throw new Error(
      'No se encontraron las columnas mínimas requeridas en el archivo (Para Cartola: Fecha y Monto/Cargo; Para Egresos: Folio y Monto/Monto Total).'
    );
  }

  // Construimos el diccionario de cada fila usando los encabezados normalizados,
  // omitiendo secciones informativas/resúmenes en cartolas históricas multi-mes.
  let encabezadosActuales = (filasCrudasSeleccionadas[filaEncabezadoIndex] || []).map((c: any) =>
    normalizarClaveColumna(String(c ?? ''))
  );

  const registrosNormalizados: Record<string, any>[] = [];
  let enSeccionMovimientos = true;

  for (let r = filaEncabezadoIndex + 1; r < filasCrudasSeleccionadas.length; r++) {
    const fila = filasCrudasSeleccionadas[r];
    if (!fila || fila.length === 0) continue;

    const filaNorm = fila.map((c: any) => normalizarClaveColumna(String(c ?? '')));
    const primeraCelda = filaNorm.find((c) => c !== '') || '';

    if (perfilActivo.tipo === 'BANCO' && perfilActivo.aliasesBanco) {
      // 1. Detectar si entramos a una sección de resumen o cabecera mensual que DEBE omitirse
      const esInicioSeccionOmitida =
        primeraCelda === 'RESUMEN COMISIONES' ||
        primeraCelda === 'SALDOS DIARIOS' ||
        primeraCelda === 'SALDOS' ||
        primeraCelda === 'SALDO INICIAL' ||
        primeraCelda === 'INFORMACION DE LA LINEA DE CREDITO' ||
        primeraCelda === 'CUPO APROBADO' ||
        primeraCelda === 'CARTOLAS HISTORICAS CUENTAS CORRIENTES' ||
        primeraCelda === 'DATOS GENERALES' ||
        primeraCelda === 'DATOS CUENTA' ||
        primeraCelda.startsWith('EMPRESA:') ||
        primeraCelda.startsWith('RUT EMPRESA:') ||
        primeraCelda.startsWith('CUENTA CORRIENTE') ||
        primeraCelda.startsWith('NUMERO CARTOLA') ||
        primeraCelda.startsWith('DESDE:') ||
        (filaNorm[0] === 'SALDO' && filaNorm[1] === 'FECHA') ||
        (filaNorm[0] === 'MONTO' && filaNorm[1] === 'DESCRIPCION COMISION');

      if (esInicioSeccionOmitida) {
        enSeccionMovimientos = false;
        continue;
      }

      if (primeraCelda === 'DETALLE MOVIMIENTOS') {
        // La fila siguiente será el encabezado de movimientos del nuevo mes
        enSeccionMovimientos = true;
        continue;
      }

      // 2. Detectar si es la fila de encabezados repetida del siguiente mes en la cartola histórica
      const tieneFecha = filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesBanco.fecha);
      const tieneMonto = filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesBanco.monto);
      const tieneGlosa = filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesBanco.glosa);
      if (tieneFecha && tieneMonto && tieneGlosa) {
        if (enSeccionMovimientos) {
          encabezadosActuales = filaNorm;
        }
        continue;
      }

      if (!enSeccionMovimientos) {
        continue;
      }
    } else if (perfilActivo.tipo === 'ERP' && perfilActivo.aliasesErp) {
      // Detectar si hay una fila de encabezados repetida a mitad de hoja (ej. 2 tablas apiladas en Egresos_v2)
      const tieneFolio = filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesErp.folio);
      const tieneMonto = filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesErp.monto);
      const tieneProvOCat =
        filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesErp.proveedor) ||
        filaContieneAlgunAlias(filaNorm, perfilActivo.aliasesErp.categoria);
      if (tieneFolio && tieneMonto && tieneProvOCat) {
        encabezadosActuales = filaNorm;
        continue;
      }
    }

    const obj: Record<string, any> = {};
    for (let c = 0; c < encabezadosActuales.length; c++) {
      const key = encabezadosActuales[c];
      if (key) {
        obj[key] = fila[c];
      }
    }
    registrosNormalizados.push(obj);
  }

  if (perfilActivo.tipo === 'BANCO') {
    const movimientos = normalizarMovimientosBanco(registrosNormalizados, perfilActivo.aliasesBanco!);
    const validacionSaldos = validarContinuidadSaldos(movimientos);

    return {
      perfilDetectado: perfilActivo,
      filaEncabezadoIndex,
      totalFilasCrudas: registrosNormalizados.length,
      tipo: 'BANCO',
      movimientosBanco: movimientos,
      validacionSaldos
    };
  } else {
    const cuotas = normalizarEgresosErp(registrosNormalizados, perfilActivo.aliasesErp!);

    return {
      perfilDetectado: perfilActivo,
      filaEncabezadoIndex,
      totalFilasCrudas: registrosNormalizados.length,
      tipo: 'ERP',
      cuotasErp: cuotas
    };
  }
}
