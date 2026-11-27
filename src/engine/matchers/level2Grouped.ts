// ============================================================================
// NIVEL 2: MATCH COMBINATORIO DE FOLIOS AGRUPADOS (1:N y N:1) DE ALTA VELOCIDAD
// ============================================================================

import { MovimientoBanco, EgresoErpFolio, ConciliacionMatch } from '../../models/schema.js';
import { puntajeSimilitudNombres, diferenciaDiasFechas } from '../textSimilarity.js';
import { esFechaCompatiblePago } from './level1Exact.js';

export interface ResultadoNivel2 {
  matchesCreados: ConciliacionMatch[];
  bancosRestantes: MovimientoBanco[];
  foliosRestantes: EgresoErpFolio[];
}

/**
 * Busca con poda rápida (Branch & Bound) un subconjunto de folios cuya suma exacta
 * sea igual al cargo bancario (1:N). Limita iteraciones para escalar a miles de datos sin demora.
 */
function buscarCombinacion1AN(
  objetivo: number,
  candidatos: EgresoErpFolio[],
  maxElementos: number = 6
): EgresoErpFolio[] | null {
  // Ordenamos descendente para podar rápido
  const lista = candidatos
    .filter((c) => c.saldo_pendiente > 0 && c.saldo_pendiente <= objetivo)
    .slice(0, 35); // Tomamos los 35 más cercanos/relevantes

  const n = lista.length;
  if (n < 2) return null;

  let iteraciones = 0;
  const MAX_ITER = 4000;

  function backtrack(
    start: number,
    k: number,
    sumaActual: number,
    camino: EgresoErpFolio[]
  ): EgresoErpFolio[] | null {
    if (++iteraciones > MAX_ITER) return null;
    if (camino.length === k) {
      return sumaActual === objetivo ? [...camino] : null;
    }

    for (let i = start; i < n; i++) {
      const f = lista[i];
      if (sumaActual + f.saldo_pendiente > objetivo) continue;
      camino.push(f);
      const res = backtrack(i + 1, k, sumaActual + f.saldo_pendiente, camino);
      if (res) return res;
      camino.pop();
    }
    return null;
  }

  const limiteK = Math.min(maxElementos, n);
  for (let k = 2; k <= limiteK; k++) {
    iteraciones = 0;
    const hallado = backtrack(0, k, 0, []);
    if (hallado) return hallado;
  }

  return null;
}

/**
 * Busca un subconjunto de 2 a 4 pagos bancarios cuya suma calce exactamente con 1 folio (N:1)
 */
function buscarCombinacionNA1(
  objetivo: number,
  candidatos: MovimientoBanco[],
  maxPagos: number = 4
): MovimientoBanco[] | null {
  const lista = candidatos
    .filter((m) => m.saldo_por_conciliar > 0 && m.saldo_por_conciliar < objetivo)
    .slice(0, 25);

  const n = lista.length;
  if (n < 2) return null;

  let iteraciones = 0;
  const MAX_ITER = 2500;

  function backtrack(
    start: number,
    k: number,
    sumaActual: number,
    camino: MovimientoBanco[]
  ): MovimientoBanco[] | null {
    if (++iteraciones > MAX_ITER) return null;
    if (camino.length === k) {
      return sumaActual === objetivo ? [...camino] : null;
    }

    for (let i = start; i < n; i++) {
      const m = lista[i];
      if (sumaActual + m.saldo_por_conciliar > objetivo) continue;
      camino.push(m);
      const res = backtrack(i + 1, k, sumaActual + m.saldo_por_conciliar, camino);
      if (res) return res;
      camino.pop();
    }
    return null;
  }

  const limiteK = Math.min(maxPagos, n);
  for (let k = 2; k <= limiteK; k++) {
    iteraciones = 0;
    const hallado = backtrack(0, k, 0, []);
    if (hallado) return hallado;
  }

  return null;
}

export function ejecutarNivel2Agrupado(
  movimientosBanco: MovimientoBanco[],
  foliosErp: EgresoErpFolio[]
): ResultadoNivel2 {
  const matchesCreados: ConciliacionMatch[] = [];
  const foliosUtilizados = new Set<string>();
  const bancosUtilizados = new Set<string>();

  // -------------------------------------------------------------------------
  // PASO 2A: 1 PAGO BANCO = MÚLTIPLES FOLIOS DEL MISMO PROVEEDOR / RUT (1:N)
  // -------------------------------------------------------------------------
  for (const mov of movimientosBanco) {
    if (mov.estado !== 'PENDIENTE' || mov.saldo_por_conciliar <= 0 || bancosUtilizados.has(mov.id)) continue;

    // 2A.1: Candidatos donde el nombre/RUT del proveedor aparece en la glosa bancaria
    const candidatosMismoProv = foliosErp
      .filter(
        (f) =>
          (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') &&
          !foliosUtilizados.has(f.id) &&
          f.saldo_pendiente <= mov.saldo_por_conciliar &&
          esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto, 100) &&
          ((mov.rut_extraido && f.rut_proveedor === mov.rut_extraido) ||
            puntajeSimilitudNombres(mov.destinatario_extraido, f.proveedor) >= 0.55 ||
            puntajeSimilitudNombres(mov.glosa_original, f.proveedor) >= 0.55)
      )
      .sort(
        (a, b) =>
          diferenciaDiasFechas(mov.fecha_movimiento, a.fecha_docto) -
          diferenciaDiasFechas(mov.fecha_movimiento, b.fecha_docto)
      );

    let grupo =
      candidatosMismoProv.length >= 2
        ? buscarCombinacion1AN(mov.saldo_por_conciliar, candidatosMismoProv, 6)
        : null;

    // 2A.2: Si la glosa bancaria es genérica (ej. "Cheque Canje", "PAGO EN LINEA SERVIPAG") o tiene solo RUT,
    // probamos agrupar folios que pertenezcan al MISMO proveedor dentro de una ventana compatible (hasta 100 días tras emisión)
    // (Ej: Cheque que paga boleta del mes anterior + mes actual de Compañía Eléctrica del Litoral o 2 boletas WOM en Servipag)
    if (!grupo) {
      const porProveedor = new Map<string, EgresoErpFolio[]>();
      for (const f of foliosErp) {
        if ((f.estado !== 'PENDIENTE' && f.estado !== 'PARCIAL') || foliosUtilizados.has(f.id)) continue;
        if (f.saldo_pendiente <= 0 || f.saldo_pendiente > mov.saldo_por_conciliar) continue;
        if (!esFechaCompatiblePago(mov.fecha_movimiento, f.fecha_docto, 100)) continue;

        const key = f.proveedor_normalizado || f.proveedor;
        if (!porProveedor.has(key)) porProveedor.set(key, []);
        porProveedor.get(key)!.push(f);
      }

      for (const listaProv of porProveedor.values()) {
        if (listaProv.length < 2) continue;
        listaProv.sort(
          (a, b) =>
            diferenciaDiasFechas(mov.fecha_movimiento, a.fecha_docto) -
            diferenciaDiasFechas(mov.fecha_movimiento, b.fecha_docto)
        );
        const hallado = buscarCombinacion1AN(mov.saldo_por_conciliar, listaProv, 4);
        if (hallado) {
          grupo = hallado;
          break;
        }
      }
    }

    if (grupo) {
      const cargoTotal = mov.saldo_por_conciliar;
      mov.monto_conciliado += cargoTotal;
      mov.saldo_por_conciliar = 0;
      mov.estado = 'CONCILIADO';
      bancosUtilizados.add(mov.id);

      const foliosNombres = grupo.map((g) => `#${g.folio_texto || g.numero_folio}`).join(', ');

      for (const folio of grupo) {
        const montoCuadre = folio.saldo_pendiente;
        folio.monto_conciliado += montoCuadre;
        folio.saldo_pendiente = 0;
        folio.estado = 'CONCILIADO';
        foliosUtilizados.add(folio.id);

        matchesCreados.push({
          id: `match_1an_${mov.id}_${folio.id}`,
          movimiento_banco_id: mov.id,
          movimiento_banco: mov,
          folio_id: folio.id,
          folio: folio,
          monto_aplicado: montoCuadre,
          diferencia_ajuste: 0,
          metodo_match: 'AUTO_SUMA_FOLIOS_1AN',
          confianza: 'ALTA',
          observacion: `Pago agrupado en banco ($${cargoTotal.toLocaleString('es-CL')}) cubre ${grupo.length} folios de "${folio.proveedor}" (${foliosNombres}).`,
          confirmado: true,
          creado_el: new Date().toISOString()
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // PASO 2B: N PAGOS BANCO = 1 FOLIO DEL MISMO PROVEEDOR / COMISIÓN+IVA (N:1)
  // -------------------------------------------------------------------------
  for (const folio of foliosErp) {
    if ((folio.estado !== 'PENDIENTE' && folio.estado !== 'PARCIAL') || foliosUtilizados.has(folio.id)) continue;

    const esFolioComisionBancaria =
      /comisi[oó]n|office banking|mantenci[oó]n|cartola/i.test(`${folio.descripcion} ${folio.folio_texto}`) ||
      /santander|banco/i.test(folio.proveedor) ||
      /bancario/i.test(folio.categoria || '');

    // 2B.1: Si es un egreso de Comisión Bancaria (ej. Comisión Office Banking + IVA en el mismo día),
    // buscamos los cargos de Comisión e IVA del mismo mes o cercanos en fecha cuya suma sea exactamente el monto del egreso
    let grupoPagos: MovimientoBanco[] | null = null;

    if (esFolioComisionBancaria) {
      const mesFolio = folio.fecha_docto.substring(0, 7);
      const bancosComision = movimientosBanco
        .filter(
          (m) =>
            m.estado === 'PENDIENTE' &&
            !bancosUtilizados.has(m.id) &&
            m.saldo_por_conciliar > 0 &&
            m.saldo_por_conciliar < folio.saldo_pendiente &&
            (m.fecha_movimiento.substring(0, 7) === mesFolio ||
              diferenciaDiasFechas(m.fecha_movimiento, folio.fecha_docto) <= 20) &&
            /comisi[oó]n|^iva$|iva comisi[oó]n|gasto administraci[oó]n|mantenci[oó]n/i.test(m.glosa_original)
        )
        .sort(
          (a, b) =>
            diferenciaDiasFechas(a.fecha_movimiento, folio.fecha_docto) -
            diferenciaDiasFechas(b.fecha_movimiento, folio.fecha_docto)
        );

      if (bancosComision.length >= 2) {
        grupoPagos = buscarCombinacionNA1(folio.saldo_pendiente, bancosComision, 3);
      }
    }

    // 2B.2: Búsqueda por similitud de nombre o RUT del proveedor
    if (!grupoPagos) {
      const bancosCompatibles = movimientosBanco
        .filter(
          (m) =>
            m.estado === 'PENDIENTE' &&
            !bancosUtilizados.has(m.id) &&
            m.saldo_por_conciliar > 0 &&
            m.saldo_por_conciliar < folio.saldo_pendiente &&
            esFechaCompatiblePago(m.fecha_movimiento, folio.fecha_docto, 65) &&
            ((m.rut_extraido && folio.rut_proveedor === m.rut_extraido) ||
              puntajeSimilitudNombres(m.destinatario_extraido, folio.proveedor) >= 0.55 ||
              puntajeSimilitudNombres(m.glosa_original, folio.proveedor) >= 0.55)
        )
        .sort(
          (a, b) =>
            diferenciaDiasFechas(a.fecha_movimiento, folio.fecha_docto) -
            diferenciaDiasFechas(b.fecha_movimiento, folio.fecha_docto)
        );

      if (bancosCompatibles.length >= 2) {
        grupoPagos = buscarCombinacionNA1(folio.saldo_pendiente, bancosCompatibles, 4);
      }
    }

    // 2B.3: Si la cartola sólo muestra el RUT ("Transf.Internet a 76.972.489-3") en 2 pagos parciales
    // al MISMO destinatario/RUT en el mismo mes o dentro de 35 días de la factura y suman exactamente el monto del folio
    if (!grupoPagos) {
      const porDestinatario = new Map<string, MovimientoBanco[]>();
      for (const m of movimientosBanco) {
        if (m.estado !== 'PENDIENTE' || bancosUtilizados.has(m.id)) continue;
        if (m.saldo_por_conciliar <= 0 || m.saldo_por_conciliar >= folio.saldo_pendiente) continue;
        if (!esFechaCompatiblePago(m.fecha_movimiento, folio.fecha_docto, 35)) continue;
        if (/cheque|servipag|sencillito|cajero|pago en linea|comisi[oó]n|^iva$/i.test(m.glosa_original)) {
          continue;
        }

        const destKey = m.rut_extraido || m.destinatario_normalizado;
        if (!destKey) continue;
        if (!porDestinatario.has(destKey)) porDestinatario.set(destKey, []);
        porDestinatario.get(destKey)!.push(m);
      }

      for (const listaDest of porDestinatario.values()) {
        if (listaDest.length < 2) continue;
        const hallado = buscarCombinacionNA1(folio.saldo_pendiente, listaDest, 3);
        if (hallado) {
          grupoPagos = hallado;
          break;
        }
      }
    }

    if (grupoPagos) {
      folio.monto_conciliado = folio.monto_total_folio;
      folio.saldo_pendiente = 0;
      folio.estado = 'CONCILIADO';
      foliosUtilizados.add(folio.id);

      const detalleMontos = grupoPagos
        .map((p) => `$${p.saldo_por_conciliar.toLocaleString('es-CL')} (${p.glosa_original})`)
        .join(' + ');

      for (const mov of grupoPagos) {
        const aplicado = mov.saldo_por_conciliar;
        mov.monto_conciliado += aplicado;
        mov.saldo_por_conciliar = 0;
        mov.estado = 'CONCILIADO';
        bancosUtilizados.add(mov.id);

        matchesCreados.push({
          id: `match_na1_${mov.id}_${folio.id}`,
          movimiento_banco_id: mov.id,
          movimiento_banco: mov,
          folio_id: folio.id,
          folio: folio,
          monto_aplicado: aplicado,
          diferencia_ajuste: 0,
          metodo_match: 'AUTO_PAGO_MULTIPLE_NA1',
          confianza: 'ALTA',
          observacion: `Folio #${folio.folio_texto || folio.numero_folio} (${folio.proveedor}) saldado mediante ${grupoPagos.length} cargos bancarios: ${detalleMontos}.`,
          confirmado: true,
          creado_el: new Date().toISOString()
        });
      }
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
