// ============================================================================
// ORQUESTADOR DEL PIPELINE DE CONCILIACIÓN EN CASCADA (0% PÉRDIDA DE DATOS)
// ============================================================================

import {
  MovimientoBanco,
  EgresoErpFolio,
  ConciliacionMatch,
  ResumenMensualCuadratura,
  ResultadoPipelineConciliacion
} from '../models/schema.js';
import { ejecutarNivel0Excepciones } from './matchers/level0Exceptions.js';
import { ejecutarNivel1Exacto } from './matchers/level1Exact.js';
import { ejecutarNivel2Agrupado } from './matchers/level2Grouped.js';
import { ejecutarNivel3Reembolsos } from './matchers/level3Refunds.js';

export function ejecutarPipelineCompleto(
  movimientosBancoCrudos: MovimientoBanco[],
  foliosErpCrudos: EgresoErpFolio[]
): ResultadoPipelineConciliacion {
  // Clonamos íntegramente todos los registros para preservar el 100% de la información original
  const bancos: MovimientoBanco[] = movimientosBancoCrudos.map((m) => ({ ...m }));
  const folios: EgresoErpFolio[] = foliosErpCrudos.map((f) => ({
    ...f,
    cuotas: f.cuotas.map((c) => ({ ...c }))
  }));

  // Separamos los documentos únicos/primarios (indice_duplicado === 1) de las copias repetidas en el Excel (indice_duplicado > 1)
  // para que un documento repetido en el Excel NUNCA le robe el pago bancario a otra factura real de otro mes.
  const foliosPrimarios = folios.filter((f) => !f.es_duplicado || f.indice_duplicado === 1);
  const foliosDuplicadosSecundarios = folios.filter((f) => f.es_duplicado && f.indice_duplicado > 1);

  // 1. NIVEL 0: Clasificación inicial de Abonos y Excepciones Bancarias
  const { excepcionesDetectadas, abonosDetectados } = ejecutarNivel0Excepciones(bancos, foliosPrimarios);

  // 2. NIVEL 1: Match Exacto 1:1 (Folio/Doc, RUT y Nombre difuso + fecha) sobre documentos primarios
  const resNivel1 = ejecutarNivel1Exacto(bancos, foliosPrimarios);

  // 3. NIVEL 2: Match Combinatorio Agrupado (1:N y N:1) sobre documentos primarios
  const resNivel2 = ejecutarNivel2Agrupado(bancos, foliosPrimarios);

  // 4. NIVEL 3: Match por Monto Exacto + Proximidad de Fecha, Lotes y Redondeo sobre documentos primarios
  const resNivel3 = ejecutarNivel3Reembolsos(bancos, foliosPrimarios);

  // Si existen cargos bancarios que TAMBIÉN son duplicados secundarios (indice_duplicado > 1) aún pendientes,
  // permitimos que busquen match contra los folios duplicados secundarios (ej. doble pago real + doble registro ERP)
  const bancosDuplicadosPendientes = bancos.filter(
    (b) => b.es_duplicado && b.indice_duplicado > 1 && b.estado === 'PENDIENTE' && b.saldo_por_conciliar > 0
  );
  const matchesDuplicadosSecundarios: ConciliacionMatch[] = [];
  if (bancosDuplicadosPendientes.length > 0 && foliosDuplicadosSecundarios.length > 0) {
    const r1Dup = ejecutarNivel1Exacto(bancosDuplicadosPendientes, foliosDuplicadosSecundarios);
    const r3Dup = ejecutarNivel3Reembolsos(bancosDuplicadosPendientes, foliosDuplicadosSecundarios);
    matchesDuplicadosSecundarios.push(...r1Dup.matchesCreados, ...r3Dup.matchesSugeridos);
  }

  // Las copias secundarias de documentos repetidos en el Excel de Egresos que no corresponden a un doble cobro bancario
  // se aíslan del listado de pendientes para no duplicar la deuda ni inflar los huérfanos, quedando visibles en "Duplicados Detectados".
  for (const fDup of foliosDuplicadosSecundarios) {
    if (fDup.estado === 'PENDIENTE') {
      fDup.estado = 'EXCEPCION_BANCARIA';
    }
  }

  // Si algún movimiento marcado originalmente como es_excepcion no encontró factura en Niveles 1-3,
  // pasa formalmente a la lista de excepciones bancarias para no ensuciar los huérfanos
  for (const b of bancos) {
    if (b.es_excepcion && b.estado === 'PENDIENTE') {
      b.estado = 'EXCEPCION_BANCARIA';
      if (!excepcionesDetectadas.some((e) => e.id === b.id)) {
        excepcionesDetectadas.push(b);
      }
    }
  }

  const todosLosMatches: ConciliacionMatch[] = [
    ...resNivel1.matchesCreados,
    ...resNivel2.matchesCreados,
    ...resNivel3.matchesSugeridos,
    ...matchesDuplicadosSecundarios
  ];

  // Partidas huérfanas reales
  const huerfanosBanco = bancos.filter(
    (b) => (b.estado === 'PENDIENTE' || b.estado === 'PARCIAL') && b.saldo_por_conciliar > 0
  );

  const huerfanosErp = folios.filter(
    (f) => (f.estado === 'PENDIENTE' || f.estado === 'PARCIAL') && f.saldo_pendiente > 0
  );

  // Registros duplicados detectados (1, 2, 3... veces)
  const duplicadosBanco = bancos.filter((b) => b.es_duplicado);
  const duplicadosErp = folios.filter((f) => f.es_duplicado);

  // 5. CÁLCULO DE RESUMEN MENSUAL Y CUADRATURA
  const mesesSet = new Set<string>();
  bancos.forEach((b) => {
    if (b.fecha_movimiento) mesesSet.add(b.fecha_movimiento.substring(0, 7));
  });
  folios.forEach((f) => {
    f.meses_involucrados.forEach((m) => mesesSet.add(m));
  });

  const mesesOrdenados = Array.from(mesesSet).sort();
  const resumenMensual: ResumenMensualCuadratura[] = [];

  for (const mes of mesesOrdenados) {
    const cargosMes = bancos
      .filter((b) => b.fecha_movimiento.startsWith(mes) && b.estado !== 'EXCEPCION_BANCARIA')
      .reduce((sum, b) => sum + b.monto_cargo, 0);

    const abonosMes = bancos
      .filter((b) => b.fecha_movimiento.startsWith(mes))
      .reduce((sum, b) => sum + b.monto_abono, 0);

    const egresosMes = folios
      .filter((f) => f.estado !== 'EXCEPCION_BANCARIA')
      .reduce((sum, f) => {
        const cuotasDelMes = f.cuotas.filter((c) => c.mes_gasto_comun === mes);
        return sum + cuotasDelMes.reduce((s, c) => s + c.monto_cuota, 0);
      }, 0);

    const conciliadoMes = todosLosMatches
      .filter((m) => m.movimiento_banco?.fecha_movimiento?.startsWith(mes))
      .reduce((sum, m) => sum + m.monto_aplicado, 0);

    const huerfanosBancoMes = huerfanosBanco
      .filter((b) => b.fecha_movimiento.startsWith(mes))
      .reduce((sum, b) => sum + b.saldo_por_conciliar, 0);

    const huerfanosErpMes = huerfanosErp.reduce((sum, f) => {
      const cuotas = f.cuotas.filter((c) => c.mes_gasto_comun === mes);
      return sum + cuotas.reduce((s, c) => s + (f.estado === 'CONCILIADO' ? 0 : c.monto_cuota), 0);
    }, 0);

    const dupBancoMes = duplicadosBanco.filter((b) => b.fecha_movimiento.startsWith(mes)).length;
    const dupErpMes = duplicadosErp.filter((f) => f.meses_involucrados.includes(mes)).length;

    const diferenciaNeta = cargosMes - egresosMes;

    resumenMensual.push({
      mes,
      total_cargos_banco: cargosMes,
      total_abonos_banco: abonosMes,
      total_egresos_erp: egresosMes,
      total_conciliado: conciliadoMes,
      diferencia_neta: diferenciaNeta,
      desfase_temporal_estimado: Math.abs(cargosMes - conciliadoMes),
      partidas_huerfanas_banco_monto: huerfanosBancoMes,
      partidas_huerfanas_erp_monto: huerfanosErpMes,
      duplicados_banco_cantidad: dupBancoMes,
      duplicados_erp_cantidad: dupErpMes,
      cuadra_perfecto: huerfanosBancoMes === 0 && huerfanosErpMes === 0
    });
  }

  return {
    movimientos_banco: bancos,
    folios_erp: folios,
    matches: todosLosMatches,
    resumen_mensual: resumenMensual,
    huerfanos_banco: huerfanosBanco,
    huerfanos_erp: huerfanosErp,
    excepciones_banco: excepcionesDetectadas,
    abonos_banco: abonosDetectados,
    duplicados_banco: duplicadosBanco,
    duplicados_erp: duplicadosErp
  };
}
