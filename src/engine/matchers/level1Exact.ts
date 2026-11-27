// ============================================================================
// NIVEL 1: MATCH EXACTO 1:1 MULTI-CRITERIO (FOLIO/DOC, RUT Y NOMBRE DIFUSO)
// ============================================================================

import { MovimientoBanco, EgresoErpFolio, ConciliacionMatch } from '../../models/schema.js';
import {
  puntajeSimilitudNombres,
  extraerPosiblesFolios,
  diferenciaDiasFechas
} from '../textSimilarity.js';

export interface ResultadoNivel1 {
  matchesCreados: ConciliacionMatch[];
  bancosRestantes: MovimientoBanco[];
  foliosRestantes: EgresoErpFolio[];
}

/**
 * Verifica si es cronológicamente válido que un cargo bancario en `fechaPagoBanco`
 * pague un documento con fecha `fechaDoctoErp`.
 * - Siempre válido si pertenecen al mismo mes contable (YYYY-MM).
 * - Inválido si la factura fue emitida más de 15 días DESPUÉS del pago en un mes posterior
 *   (ej. impide que un cheque de abril pague una factura emitida en diciembre).
 * - Inválido si el pago ocurre más de `maxDiasDespues` días después de la emisión.
 */
export function esFechaCompatiblePago(
  fechaPagoBanco: string,
  fechaDoctoErp: string,
  maxDiasDespues: number = 120
): boolean {
  if (!fechaPagoBanco || !fechaDoctoErp) return true;
  const mesPago = fechaPagoBanco.substring(0, 7);
  const mesDocto = fechaDoctoErp.substring(0, 7);
  if (mesPago === mesDocto) return true;

  // Si la fecha del documento viene como día 01 del mes (columna "Mes"), no puede pagarse en un mes anterior
  if (fechaDoctoErp.endsWith('-01') && mesPago < mesDocto) {
    return false;
  }

  const dPago = new Date(fechaPagoBanco).getTime();
  const dDocto = new Date(fechaDoctoErp).getTime();
  if (isNaN(dPago) || isNaN(dDocto)) return true;

  const diffDias = Math.round((dPago - dDocto) / (1000 * 60 * 60 * 24)); // positivo si el pago es posterior a la factura
  if (diffDias < -15) return false;
  if (diffDias > maxDiasDespues) return false;
  return true;
}

/**
 * Calcula una distancia cronológica inteligente con prioridad FIFO:
 * - Si `fechaDoctoErp` viene sólo a nivel de mes (`YYYY-MM-01`), se estima su emisión a mitad de mes (`YYYY-MM-15`)
 *   para que los pagos realizados en los primeros días del mes M (ej. día 02 o 05) prioricen saldar
 *   la factura pendiente del mes M-1 (FIFO) antes que una factura de fines del mes M.
 */
export function distanciaCronologicaPago(fechaPagoBanco: string, fechaDoctoErp: string): number {
  const esSoloMes = fechaDoctoErp.endsWith('-01');
  const fechaDoctoEfectiva = esSoloMes ? `${fechaDoctoErp.substring(0, 7)}-18` : fechaDoctoErp;

  const dPago = new Date(fechaPagoBanco).getTime();
  const dDocto = new Date(fechaDoctoEfectiva).getTime();
  if (isNaN(dPago) || isNaN(dDocto)) return 999;

  const diffDias = Math.round((dPago - dDocto) / (1000 * 60 * 60 * 24)); // positivo si el pago es posterior a la factura
  const mismoMes = fechaPagoBanco.substring(0, 7) === fechaDoctoErp.substring(0, 7);

  if (!mismoMes && diffDias < -7) {
    // El pago ocurrió en un mes anterior y más de 7 días ANTES de que se emitiera la factura -> alta penalización
    return Math.abs(diffDias) * 4 + 120;
  }
  if (diffDias < 0) {
    // Si la factura tiene fecha de emisión posterior al pago, agregamos una penalización moderada (+35)
    // para que el motor prefiera primero saldar facturas ya emitidas (ej. factura del mes anterior pagada el día 2)
    return Math.abs(diffDias) + 35;
  }
  return Math.abs(diffDias);
}

/**
 * Verifica si el cargo bancario corresponde al Monto Líquido de una Boleta de Honorarios (BHE)
 * descontando la retención legal del SII en Chile (14.5% en 2025, 13.75% en 2024, 15.25% en 2026).
 */
export function verificarCalceBoletaHonorarios(
  montoCargoBanco: number,
  folio: EgresoErpFolio
): { calza: boolean; porcentajeRetencion: number; montoRetencion: number } {
  const esContextoHonorarios =
    /honorario|bhe|boleta/i.test(folio.tipo_documento || '') ||
    /honorario|reemplazo|contabilidad|asesoria/i.test(folio.categoria || '') ||
    /honorario|bhe|reemplazo/i.test(folio.descripcion || '');

  const tasasRetencion = [
    { pct: 14.5, factor: 0.855 },
    { pct: 13.75, factor: 0.8625 },
    { pct: 15.25, factor: 0.8475 },
    { pct: 13.0, factor: 0.87 }
  ];

  for (const t of tasasRetencion) {
    const liquidoEsperado = Math.round(folio.saldo_pendiente * t.factor);
    const tol = esContextoHonorarios ? 3 : 0;
    if (Math.abs(liquidoEsperado - montoCargoBanco) <= tol && esContextoHonorarios) {
      return {
        calza: true,
        porcentajeRetencion: t.pct,
        montoRetencion: folio.saldo_pendiente - montoCargoBanco
      };
    }
  }

  return { calza: false, porcentajeRetencion: 0, montoRetencion: 0 };
}

function aplicarMatch1A1(
  mov: MovimientoBanco,
  folio: EgresoErpFolio,
  metodo: ConciliacionMatch['metodo_match'],
  observacion: string,
  foliosUtilizados: Set<string>,
  bancosUtilizados: Set<string>,
  matchesCreados: ConciliacionMatch[],
  forzarCierreRetencionBhe: boolean = false
) {
  const montoAplicado = mov.saldo_por_conciliar;
  const diferenciaAjuste = forzarCierreRetencionBhe ? montoAplicado - folio.saldo_pendiente : 0;
  const coincideTotal = forzarCierreRetencionBhe || folio.saldo_pendiente === montoAplicado;

  mov.monto_conciliado += montoAplicado;
  mov.saldo_por_conciliar = 0;
  mov.estado = 'CONCILIADO';
  bancosUtilizados.add(mov.id);

  if (forzarCierreRetencionBhe) {
    folio.monto_conciliado = folio.monto_total_folio;
    folio.saldo_pendiente = 0;
    folio.estado = 'CONCILIADO';
    foliosUtilizados.add(folio.id);
  } else {
    folio.monto_conciliado += montoAplicado;
    folio.saldo_pendiente = Math.max(0, folio.saldo_pendiente - montoAplicado);
    folio.estado = folio.saldo_pendiente === 0 ? 'CONCILIADO' : 'PARCIAL';
    if (folio.saldo_pendiente === 0) {
      foliosUtilizados.add(folio.id);
    }
  }

  matchesCreados.push({
    id: `match_${mov.id}_${folio.id}_${matchesCreados.length}`,
    movimiento_banco_id: mov.id,
    movimiento_banco: mov,
    folio_id: folio.id,
    folio: folio,
    monto_aplicado: montoAplicado,
    diferencia_ajuste: diferenciaAjuste,
    metodo_match: coincideTotal ? metodo : 'AUTO_CUOTAS_PRORRATEADAS',
    confianza: 'ALTA',
    observacion,
    confirmado: true,
    creado_el: new Date().toISOString()
  });
}

/**
 * Ejecuta el Nivel 1 en 3 sub-pasadas de alta precisión:
 * 1A: Coincidencia de N° Documento / Folio en glosa + Monto exacto
 * 1B: Coincidencia de RUT extraído + Monto exacto (desempatando por fecha más cercana)
 * 1C: Coincidencia de Monto exacto + Nombre de proveedor/descripción compatible (desempatando por mayor similitud y fecha más cercana)
 */
export function ejecutarNivel1Exacto(
  movimientosBanco: MovimientoBanco[],
  foliosErp: EgresoErpFolio[]
): ResultadoNivel1 {
  const matchesCreados: ConciliacionMatch[] = [];
  const foliosUtilizados = new Set<string>();
  const bancosUtilizados = new Set<string>();

  // -------------------------------------------------------------------------
  // SUB-PASADA 1A: N° DOCUMENTO / FOLIO EXPLÍCITO + MONTO EXACTO
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    const posiblesFolios = extraerPosiblesFolios(mov.glosa_original, mov.numero_documento);
    if (posiblesFolios.length === 0) continue;

    const candidatos = foliosErp
      .filter(
        (f) =>
          !foliosUtilizados.has(f.id) &&
          (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') &&
          posiblesFolios.includes(f.numero_folio) &&
          diferenciaDiasFechas(mov.fecha_movimiento, f.fecha_docto) <= 60 &&
          (f.saldo_pendiente === mov.saldo_por_conciliar ||
            f.cuotas.some((c) => c.monto_cuota === mov.saldo_por_conciliar))
      )
      .sort(
        (a, b) =>
          distanciaCronologicaPago(mov.fecha_movimiento, a.fecha_docto) -
          distanciaCronologicaPago(mov.fecha_movimiento, b.fecha_docto)
      );

    if (candidatos.length > 0) {
      const candidato = candidatos[0];
      aplicarMatch1A1(
        mov,
        candidato,
        'AUTO_FOLIO_DOCUMENTO',
        `Match directo por N° Documento/Folio #${candidato.folio_texto || candidato.numero_folio} y monto exacto ($${mov.saldo_por_conciliar.toLocaleString('es-CL')}).`,
        foliosUtilizados,
        bancosUtilizados,
        matchesCreados
      );
    }
  }

  // -------------------------------------------------------------------------
  // SUB-PASADA 1B: RUT EXTRAÍDO + MONTO EXACTO
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;
    if (!mov.rut_extraido) continue;

    const candidatosRut = foliosErp
      .filter(
        (f) =>
          !foliosUtilizados.has(f.id) &&
          (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') &&
          f.rut_proveedor === mov.rut_extraido &&
          esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto) &&
          (f.saldo_pendiente === mov.saldo_por_conciliar ||
            f.cuotas.some((c) => c.monto_cuota === mov.saldo_por_conciliar))
      )
      .sort((a, b) => {
        const distA = distanciaCronologicaPago(mov.fecha_movimiento, a.fecha_docto);
        const distB = distanciaCronologicaPago(mov.fecha_movimiento, b.fecha_docto);
        if (distA <= 55 && distB <= 55) {
          return a.fecha_docto.localeCompare(b.fecha_docto) || a.orden_linea - b.orden_linea;
        }
        return distA - distB;
      });

    if (candidatosRut.length > 0) {
      const mejor = candidatosRut[0];
      aplicarMatch1A1(
        mov,
        mejor,
        'AUTO_RUT_EXACTO',
        `Match por RUT (${mov.rut_extraido}) y monto exacto ($${mov.saldo_por_conciliar.toLocaleString('es-CL')}) con Folio #${mejor.folio_texto || mejor.numero_folio}.`,
        foliosUtilizados,
        bancosUtilizados,
        matchesCreados
      );
    }
  }

  // -------------------------------------------------------------------------
  // SUB-PASADA 1C: MONTO EXACTO + SIMILITUD DE NOMBRE / ABREVIATURA + FECHA (FIFO <= 55d)
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    const candidatosMonto = foliosErp.filter(
      (f) =>
        !foliosUtilizados.has(f.id) &&
        (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') &&
        esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto, 95) &&
        (f.saldo_pendiente === mov.saldo_por_conciliar ||
          (f.cantidad_cuotas > 1 && f.cuotas.some((c) => c.monto_cuota === mov.saldo_por_conciliar)))
    );

    if (candidatosMonto.length === 0) continue;

    // Evaluamos el puntaje de similitud de nombre y en caso de igual proveedor dentro de 55 días aplicamos prioridad FIFO
    let mejorCandidato: EgresoErpFolio | null = null;
    let mejorPuntaje = -1;
    let menorDistancia = 99999;

    for (const f of candidatosMonto) {
      const scoreProv = puntajeSimilitudNombres(mov.destinatario_extraido, f.proveedor);
      const scoreGlosaFull = puntajeSimilitudNombres(mov.glosa_original, f.proveedor);
      const scoreDesc = puntajeSimilitudNombres(mov.destinatario_extraido, f.descripcion);
      const scoreNombre = Math.max(scoreProv, scoreGlosaFull, scoreDesc);

      if (scoreNombre >= 0.55) {
        const dist = distanciaCronologicaPago(mov.fecha_movimiento, f.fecha_docto);
        const ambosCercanos = dist <= 55 && menorDistancia <= 55;
        const esMejorFifo =
          ambosCercanos &&
          mejorCandidato !== null &&
          (f.fecha_docto.localeCompare(mejorCandidato.fecha_docto) < 0 ||
            (f.fecha_docto === mejorCandidato.fecha_docto && f.orden_linea < mejorCandidato.orden_linea));

        if (
          !mejorCandidato ||
          scoreNombre > mejorPuntaje + 0.08 ||
          (Math.abs(scoreNombre - mejorPuntaje) <= 0.08 && (esMejorFifo || (!ambosCercanos && dist < menorDistancia)))
        ) {
          mejorPuntaje = scoreNombre;
          menorDistancia = dist;
          mejorCandidato = f;
        }
      }
    }

    if (mejorCandidato) {
      aplicarMatch1A1(
        mov,
        mejorCandidato,
        'AUTO_EXACTO_1A1',
        `Match 1:1 por monto ($${mov.saldo_por_conciliar.toLocaleString('es-CL')}) y proveedor "${mejorCandidato.proveedor}" (Folio #${mejorCandidato.folio_texto || mejorCandidato.numero_folio}).`,
        foliosUtilizados,
        bancosUtilizados,
        matchesCreados
      );
    }
  }

  // -------------------------------------------------------------------------
  // SUB-PASADA 1D: BOLETAS DE HONORARIOS (BHE) LÍQUIDO EN BANCO = BRUTO - RETENCIÓN SII
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    let mejorFolioBhe: EgresoErpFolio | null = null;
    let mejorRetencion = { pct: 14.5, monto: 0 };
    let menorDist = 99999;

    for (const f of foliosErp) {
      if (foliosUtilizados.has(f.id) || (f.estado !== 'PENDIENTE' && f.estado !== 'PARCIAL')) continue;
      if (!esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto, 75)) continue;

      const verif = verificarCalceBoletaHonorarios(mov.saldo_por_conciliar, f);
      if (!verif.calza) continue;

      const scoreProv = Math.max(
        puntajeSimilitudNombres(mov.destinatario_extraido, f.proveedor),
        puntajeSimilitudNombres(mov.glosa_original, f.proveedor)
      );
      const coincideRut = mov.rut_extraido && f.rut_proveedor && mov.rut_extraido === f.rut_proveedor;
      const esChequeORutSinNombre =
        /cheque|servipag|sencillito|cajero/i.test(mov.glosa_original) ||
        (Boolean(mov.rut_extraido) && !f.rut_proveedor);

      if (scoreProv >= 0.5 || coincideRut || esChequeORutSinNombre) {
        const dist = distanciaCronologicaPago(mov.fecha_movimiento, f.fecha_docto);
        if (
          dist <= 75 &&
          (!mejorFolioBhe ||
            f.fecha_docto.localeCompare(mejorFolioBhe.fecha_docto) < 0 ||
            (f.fecha_docto === mejorFolioBhe.fecha_docto && dist < menorDist))
        ) {
          menorDist = dist;
          mejorFolioBhe = f;
          mejorRetencion = { pct: verif.porcentajeRetencion, monto: verif.montoRetencion };
        }
      }
    }

    if (mejorFolioBhe) {
      aplicarMatch1A1(
        mov,
        mejorFolioBhe,
        'AUTO_EXACTO_1A1',
        `Match Boleta de Honorarios (Folio #${mejorFolioBhe.folio_texto || mejorFolioBhe.numero_folio} de "${mejorFolioBhe.proveedor}"): Pago líquido en banco ($${mov.saldo_por_conciliar.toLocaleString('es-CL')}) = Monto Bruto ($${mejorFolioBhe.monto_total_folio.toLocaleString('es-CL')}) menos Retención SII ${mejorRetencion.pct}% ($${mejorRetencion.monto.toLocaleString('es-CL')}).`,
        foliosUtilizados,
        bancosUtilizados,
        matchesCreados,
        true
      );
    }
  }

  const bancosRestantes = movimientosBanco.filter((m) => !bancosUtilizados.has(m.id));
  const foliosRestantes = foliosErp.filter((f) => !foliosUtilizados.has(f.id));

  return {
    matchesCreados,
    bancosRestantes,
    foliosRestantes
  };
}
