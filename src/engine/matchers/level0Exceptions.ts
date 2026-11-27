// ============================================================================
// NIVEL 0: CLASIFICACIÓN DE EXCEPCIONES BANCARIAS Y ABONOS (SIN PÉRDIDA)
// ============================================================================

import { MovimientoBanco, EgresoErpFolio } from '../../models/schema.js';

export interface ResultadoNivel0 {
  movimientosParaConciliar: MovimientoBanco[];
  excepcionesDetectadas: MovimientoBanco[];
  abonosDetectados: MovimientoBanco[];
}

/**
 * Clasifica los movimientos bancarios asegurando 0% de pérdida de datos:
 * - Los Abonos/Ingresos se separan en `abonosDetectados` (estado = 'ABONO_INGRESO').
 * - Las Excepciones (DAPs, comisiones, cheques devueltos) SOLO se aíslan como excepción
 *   si NO existe ningún folio en el ERP por ese mismo monto (porque a veces el banco
 *   emite factura electrónica por la comisión y sí viene en el ERP/SII).
 */
export function ejecutarNivel0Excepciones(
  movimientos: MovimientoBanco[],
  foliosErp: EgresoErpFolio[]
): ResultadoNivel0 {
  const paraConciliar: MovimientoBanco[] = [];
  const excepciones: MovimientoBanco[] = [];
  const abonos: MovimientoBanco[] = [];

  const montosEnErp = new Set<number>(foliosErp.map((f) => f.saldo_pendiente));
  const hayEgresosComisionBancaria = foliosErp.some(
    (f) =>
      /comisi[oó]n|office banking|mantenci[oó]n|cartola/i.test(f.descripcion) ||
      /cartola/i.test(f.folio_texto) ||
      /santander|banco/i.test(f.proveedor) ||
      /bancario/i.test(f.categoria || '')
  );

  for (const m of movimientos) {
    if (m.estado === 'ABONO_INGRESO' || (m.monto_abono > 0 && m.monto_cargo === 0)) {
      m.estado = 'ABONO_INGRESO';
      abonos.push(m);
      continue;
    }

    if (m.es_excepcion || m.estado === 'EXCEPCION_BANCARIA') {
      // Si en el ERP sí existe una factura/egreso por este monto exacto o existen egresos por comisión bancaria
      // (ej. Comisión Office Banking + IVA = Factura/Cartola Santander), permitimos que pase al motor de match;
      // si tras los Niveles 1-3 no se concilia, cascadeEngine lo devuelve automáticamente a EXCEPCION_BANCARIA.
      const esComisionOIva = /comisi[oó]n|^iva$|iva comisi[oó]n|gasto administraci[oó]n|mantenci[oó]n/i.test(
        m.glosa_original
      );
      if (montosEnErp.has(m.monto_cargo) || (esComisionOIva && hayEgresosComisionBancaria)) {
        m.estado = 'PENDIENTE';
        paraConciliar.push(m);
      } else {
        m.estado = 'EXCEPCION_BANCARIA';
        excepciones.push(m);
      }
    } else {
      paraConciliar.push(m);
    }
  }

  return {
    movimientosParaConciliar: paraConciliar,
    excepcionesDetectadas: excepciones,
    abonosDetectados: abonos
  };
}
