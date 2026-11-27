// ============================================================================
// AGRUPADOR INTELIGENTE DE CUOTAS Y SEPARADOR DE DUPLICADOS / PROVEEDORES
// ============================================================================

import { EgresoErpCuota, EgresoErpFolio } from '../models/schema.js';
import { normalizarTextoEmpresa } from './textSimilarity.js';

/**
 * Agrupa cuotas prorrateadas (mismo Folio y mismo Proveedor en distintos meses)
 * pero MANTIENE SEPARADOS:
 * 1. Folios de igual número que pertenecen a proveedores distintos (ej. Factura #33 de dos empresas distintas).
 * 2. Registros duplicados en el mismo mes (marcándolos como Duplicado 1 de N, 2 de N, etc., para no alterar el monto real de la factura ni perder ninguna fila).
 */
export function agruparCuotasPorFolio(cuotas: EgresoErpCuota[]): EgresoErpFolio[] {
  const mapaFolios = new Map<string, EgresoErpFolio>();

  for (const cuota of cuotas) {
    const provNorm = normalizarTextoEmpresa(cuota.proveedor);
    const folioTxt = (cuota.folio_texto || String(cuota.numero_folio)).trim();
    const esFolioGenerico =
      /^cartola$/i.test(folioTxt) ||
      /^s\/f/i.test(folioTxt) ||
      /^rol\s/i.test(folioTxt) ||
      /^f29\s/i.test(folioTxt);

    // Si es un duplicado o un folio genérico ("Cartola", "Rol...", "F29..."), cada línea mantiene su propio folio independiente
    const dupSuffix = cuota.es_duplicado ? `_dup_${cuota.indice_duplicado}` : '';
    const baseKey = esFolioGenerico
      ? `${folioTxt}_${provNorm}_linea_${cuota.orden_linea}`
      : `${folioTxt}_${provNorm}${dupSuffix}`;

    let claveFinal = baseKey;
    if (mapaFolios.has(claveFinal)) {
      const existente = mapaFolios.get(claveFinal)!;
      const mismoMesYaExiste = existente.meses_involucrados.includes(cuota.mes_gasto_comun);
      const diceCuota = /cuota/i.test(cuota.descripcion) && !/^rol\s/i.test(folioTxt);
      if (mismoMesYaExiste || !diceCuota) {
        // Son documentos separados
        claveFinal = `${baseKey}_linea_${cuota.orden_linea}`;
      }
    }

    if (!mapaFolios.has(claveFinal)) {
      mapaFolios.set(claveFinal, {
        id: `folio_${cuota.numero_folio}_${cuota.orden_linea}`,
        orden_linea: cuota.orden_linea,
        numero_folio: cuota.numero_folio,
        folio_texto: folioTxt,
        proveedor: cuota.proveedor,
        proveedor_normalizado: provNorm,
        rut_proveedor: cuota.rut_proveedor,
        categoria: cuota.categoria,
        tipo_documento: cuota.tipo_documento,
        descripcion: cuota.descripcion,
        fecha_docto: cuota.fecha_docto,
        monto_total_folio: 0,
        monto_conciliado: 0,
        saldo_pendiente: 0,
        cantidad_cuotas: 0,
        cuotas: [],
        estado: 'PENDIENTE',
        meses_involucrados: [],
        es_duplicado: cuota.es_duplicado,
        indice_duplicado: cuota.indice_duplicado,
        total_duplicados: cuota.total_duplicados,
        etiqueta_duplicado: cuota.etiqueta_duplicado
      });
    }

    const folioObj = mapaFolios.get(claveFinal)!;
    folioObj.cuotas.push(cuota);
    folioObj.monto_total_folio += cuota.monto_cuota;
    folioObj.saldo_pendiente += cuota.monto_cuota;
    folioObj.cantidad_cuotas += 1;

    if (!folioObj.meses_involucrados.includes(cuota.mes_gasto_comun)) {
      folioObj.meses_involucrados.push(cuota.mes_gasto_comun);
    }
  }

  return Array.from(mapaFolios.values()).sort((a, b) => a.orden_linea - b.orden_linea);
}
