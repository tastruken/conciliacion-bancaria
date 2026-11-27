// ============================================================================
// NIVEL 3: MATCH POR MONTO EXACTO + PROXIMIDAD CRONOLÓGICA, LOTES Y REDONDEO
// ============================================================================

import { MovimientoBanco, EgresoErpFolio, ConciliacionMatch } from '../../models/schema.js';
import { puntajeSimilitudNombres, diferenciaDiasFechas } from '../textSimilarity.js';
import { distanciaCronologicaPago, esFechaCompatiblePago } from './level1Exact.js';

export interface ResultadoNivel3 {
  matchesSugeridos: ConciliacionMatch[];
  bancosRestantes: MovimientoBanco[];
  foliosRestantes: EgresoErpFolio[];
}

/**
 * Nivel 3 de máxima cobertura para reducir a ~0 las partidas manuales:
 * - 3A: Emparejamiento óptimo por Monto Exacto + Proximidad de Fecha (resuelve glosas genéricas,
 *       cheques, reembolsos al administrador y múltiples facturas de igual monto ordenadas por fecha).
 * - 3B: Suma exacta 1:N por cercanía temporal (2 o 3 facturas pagadas en un solo cargo con glosa genérica).
 * - 3C: Match con tolerancia de redondeo (hasta $1.000 CLP) cuando el proveedor coincide, registrando el ajuste exacto.
 */
export function ejecutarNivel3Reembolsos(
  movimientosBanco: MovimientoBanco[],
  foliosErp: EgresoErpFolio[]
): ResultadoNivel3 {
  const matchesSugeridos: ConciliacionMatch[] = [];
  const foliosUtilizados = new Set<string>();
  const bancosUtilizados = new Set<string>();

  // -------------------------------------------------------------------------
  // SUB-PASADA 3A: MONTO EXACTO + EMPAREJAMIENTO POR CERCANÍA DE FECHA
  // -------------------------------------------------------------------------
  // Agrupamos movimientos y folios pendientes por monto exacto para emparejarlos óptimamente
  const bancosPorMonto = new Map<number, MovimientoBanco[]>();
  for (const m of movimientosBanco) {
    if (m.estado !== 'PENDIENTE' || m.saldo_por_conciliar <= 0) continue;
    const monto = m.saldo_por_conciliar;
    if (!bancosPorMonto.has(monto)) bancosPorMonto.set(monto, []);
    bancosPorMonto.get(monto)!.push(m);
  }

  const foliosPorMonto = new Map<number, EgresoErpFolio[]>();
  for (const f of foliosErp) {
    if (f.estado !== 'PENDIENTE' && f.estado !== 'PARCIAL') continue;
    if (f.saldo_pendiente <= 0) continue;
    const monto = f.saldo_pendiente;
    if (!foliosPorMonto.has(monto)) foliosPorMonto.set(monto, []);
    foliosPorMonto.get(monto)!.push(f);
  }

  for (const [monto, listaBancos] of bancosPorMonto.entries()) {
    const listaFolios = foliosPorMonto.get(monto);
    if (!listaFolios || listaFolios.length === 0) continue;

    // Construimos todos los pares posibles para este monto y los ordenamos por mejor afinidad y menor distancia de días
    interface ParCandidato {
      mov: MovimientoBanco;
      folio: EgresoErpFolio;
      dias: number;
      similitud: number;
    }

    const pares: ParCandidato[] = [];
    for (const mov of listaBancos) {
      for (const folio of listaFolios) {
        if (!esFechaCompatiblePago(mov.fecha_movimiento, folio.fecha_docto, 115)) continue;
        const dias = distanciaCronologicaPago(mov.fecha_movimiento, folio.fecha_docto);
        const sim = Math.max(
          puntajeSimilitudNombres(mov.destinatario_extraido, folio.proveedor),
          puntajeSimilitudNombres(mov.glosa_original, folio.proveedor),
          puntajeSimilitudNombres(mov.destinatario_extraido, folio.descripcion)
        );
        pares.push({ mov, folio, dias, similitud: sim });
      }
    }

    pares.sort((a, b) => {
      if (Math.abs(b.similitud - a.similitud) > 0.15) {
        return b.similitud - a.similitud;
      }
      if (a.dias !== b.dias) {
        return a.dias - b.dias;
      }
      return a.mov.orden_linea - b.mov.orden_linea;
    });

    for (const par of pares) {
      const { mov, folio, dias, similitud } = par;
      if (bancosUtilizados.has(mov.id) || foliosUtilizados.has(folio.id)) continue;

      mov.monto_conciliado += monto;
      mov.saldo_por_conciliar = 0;
      mov.estado = 'CONCILIADO';
      bancosUtilizados.add(mov.id);

      folio.monto_conciliado += monto;
      folio.saldo_pendiente = 0;
      folio.estado = 'CONCILIADO';
      foliosUtilizados.add(folio.id);

      const esAltaConfianza = similitud >= 0.3 || (listaBancos.length === 1 && listaFolios.length === 1) || dias <= 45;

      matchesSugeridos.push({
        id: `match_monto_${mov.id}_${folio.id}`,
        movimiento_banco_id: mov.id,
        movimiento_banco: mov,
        folio_id: folio.id,
        folio: folio,
        monto_aplicado: monto,
        diferencia_ajuste: 0,
        metodo_match: similitud >= 0.25 ? 'AUTO_MONTO_FECHA_CERCANA' : 'AUTO_REEMBOLSO_SUGERIDO',
        confianza: esAltaConfianza ? 'ALTA' : 'MEDIA',
        observacion: `Cruce por monto exacto ($${monto.toLocaleString('es-CL')}): Cargo "${mov.destinatario_extraido}" (${mov.fecha_movimiento}) ↔ Folio #${folio.folio_texto || folio.numero_folio} de "${folio.proveedor}" (${folio.fecha_docto}).`,
        confirmado: true,
        creado_el: new Date().toISOString()
      });
    }
  }

  // -------------------------------------------------------------------------
  // SUB-PASADA 3B: SUMA DE 2 O 3 FOLIOS CERCANOS EN FECHA = 1 CARGO BANCARIO
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    const foliosDisp = foliosErp
      .filter(
        (f) =>
          (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') &&
          !foliosUtilizados.has(f.id) &&
          f.saldo_pendiente > 0 &&
          f.saldo_pendiente < mov.saldo_por_conciliar &&
          esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto, 90)
      )
      .sort(
        (a, b) =>
          diferenciaDiasFechas(mov.fecha_movimiento, a.fecha_docto) -
          diferenciaDiasFechas(mov.fecha_movimiento, b.fecha_docto)
      )
      .slice(0, 25);

    let combinacionHallada: EgresoErpFolio[] | null = null;

    // Buscamos parejas o tríos exactos
    for (let i = 0; i < foliosDisp.length && !combinacionHallada; i++) {
      for (let j = i + 1; j < foliosDisp.length && !combinacionHallada; j++) {
        const suma2 = foliosDisp[i].saldo_pendiente + foliosDisp[j].saldo_pendiente;
        if (suma2 === mov.saldo_por_conciliar) {
          combinacionHallada = [foliosDisp[i], foliosDisp[j]];
          break;
        }
        for (let k = j + 1; k < foliosDisp.length; k++) {
          if (suma2 + foliosDisp[k].saldo_pendiente === mov.saldo_por_conciliar) {
            combinacionHallada = [foliosDisp[i], foliosDisp[j], foliosDisp[k]];
            break;
          }
        }
      }
    }

    if (combinacionHallada) {
      const totalCargo = mov.saldo_por_conciliar;
      mov.monto_conciliado += totalCargo;
      mov.saldo_por_conciliar = 0;
      mov.estado = 'CONCILIADO';
      bancosUtilizados.add(mov.id);

      const listaFoliosStr = combinacionHallada.map((c) => `#${c.numero_folio}`).join(', ');
      for (const f of combinacionHallada) {
        const aplicado = f.saldo_pendiente;
        f.monto_conciliado += aplicado;
        f.saldo_pendiente = 0;
        f.estado = 'CONCILIADO';
        foliosUtilizados.add(f.id);

        matchesSugeridos.push({
          id: `match_lote_${mov.id}_${f.id}`,
          movimiento_banco_id: mov.id,
          movimiento_banco: mov,
          folio_id: f.id,
          folio: f,
          monto_aplicado: aplicado,
          diferencia_ajuste: 0,
          metodo_match: 'AUTO_SUMA_FOLIOS_1AN',
          confianza: 'MEDIA',
          observacion: `Cargo bancario de $${totalCargo.toLocaleString('es-CL')} calza con la suma exacta de los folios ${listaFoliosStr}.`,
          confirmado: true,
          creado_el: new Date().toISOString()
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // SUB-PASADA 3C: MATCH CON TOLERANCIA DE REDONDEO / AJUSTE MENOR (<= $1.000)
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    for (const folio of foliosErp) {
      if ((folio.estado !== 'PENDIENTE' && folio.estado !== 'PARCIAL') || foliosUtilizados.has(folio.id)) continue;
      if (!esFechaCompatiblePago(mov.fecha_movimiento, folio.fecha_docto, 90)) continue;

      const diff = Math.abs(mov.saldo_por_conciliar - folio.saldo_pendiente);
      const toleranciaMax = Math.min(1000, Math.round(folio.saldo_pendiente * 0.02));

      if (diff > 0 && diff <= toleranciaMax) {
        const sim = Math.max(
          puntajeSimilitudNombres(mov.destinatario_extraido, folio.proveedor),
          puntajeSimilitudNombres(mov.glosa_original, folio.proveedor)
        );

        if (sim >= 0.55 || (mov.rut_extraido && mov.rut_extraido === folio.rut_proveedor)) {
          const montoAplicado = mov.saldo_por_conciliar;
          const ajuste = mov.saldo_por_conciliar - folio.saldo_pendiente;

          mov.monto_conciliado += montoAplicado;
          mov.saldo_por_conciliar = 0;
          mov.estado = 'CONCILIADO';
          bancosUtilizados.add(mov.id);

          folio.monto_conciliado = folio.monto_total_folio;
          folio.saldo_pendiente = 0;
          folio.estado = 'CONCILIADO';
          foliosUtilizados.add(folio.id);

          matchesSugeridos.push({
            id: `match_ajuste_${mov.id}_${folio.id}`,
            movimiento_banco_id: mov.id,
            movimiento_banco: mov,
            folio_id: folio.id,
            folio: folio,
            monto_aplicado: montoAplicado,
            diferencia_ajuste: ajuste,
            metodo_match: 'AUTO_AJUSTE_REDONDEO',
            confianza: 'MEDIA',
            observacion: `Match por proveedor "${folio.proveedor}" (Folio #${folio.numero_folio}) con diferencia de redondeo de $${ajuste.toLocaleString('es-CL')}.`,
            confirmado: true,
            creado_el: new Date().toISOString()
          });
          break;
        }
      }
    }
  }

  const bancosRestantes = movimientosBanco.filter((m) => !bancosUtilizados.has(m.id));
  const foliosRestantes = foliosErp.filter((f) => !foliosUtilizados.has(f.id));

  return {
    matchesSugeridos,
    bancosRestantes,
    foliosRestantes
  };
}
