# Reglas Permanentes del Proyecto · Conciliación Bancaria ComunidadFeliz

Estas reglas aplican a todo agente o subagente que analice, audite o modifique este repositorio.

## 1. Arquitectura e Invariantes de Dominio (No Romper)
- **100 % Local y Privado**: Prohibido agregar llamadas a APIs externas, telemetría o dependencias de servidor backend. Todo el procesamiento Excel/conciliación debe ejecutarse en el navegador.
- **Deploy Portable (`base: './'`)**: `vite.config.ts` DEBE mantener `base: './'` para que `dist/index.html` cargue `./assets/...` con rutas relativas (soporta raíz y subcarpetas como `/conciliador/`).
- **Regla Bancaria Estricta (Solo Cargos)**: Descartar siempre Abonos, Saldos, filas de totales/resúmenes y filas sin fecha válida (las filas con monto sin fecha van a `discardedNoDateRows`, jamás inventar `YYYY-MM-01`).
- **ComunidadFeliz Real**:
  - Soportar tanto `Fecha Giro` exacta como exportaciones que solo traen columna `Mes` (`hasExactDate: false`).
  - Excluir egresos `Anulado` / `Rechazado` / `Eliminado` y reversas/ajustes negativos (`Monto < 0`).
  - Mantener clasificación contable en 3 niveles: `Gasto Operacional`, `Fondo de Reserva` y `Otros Fondos / Terceros`, con soporte de chips `Mixto` y overrides del usuario.
  - Nunca imprimir fechas ficticias `01/MM/YYYY` en UI ni en Excel cuando `hasExactDate === false`.
- **Blindajes del Motor de Pareo (`src/engine/matcher.ts` y `src/engine/fuzzy.ts`)**:
  - `parseDateValue()` debe retornar `null` de inmediato para números fuera del rango serial Excel `(25000..80000)` (previene recursión infinita en montos de 5 dígitos).
  - `computeGlosaSimilarity()` debe retornar `0` exacto si `matchedTokens.length === 0`, manteniendo `'traspaso'`, `'servicio'`, `'servicios'` y `'serv'` en `STOP_WORDS`.
  - No cruzar glosas bancarias nominales (`TRASPASO A:...`) con `fuzzy === 0` en Fase 1A, en montos redondos, en arrastre 1–10 de enero ni en `2C` (mismo Folio).
  - En `2D-1` (Subset Sum 1:N por glosa sin fecha exacta), agrupar siempre por un **único proveedor** por transferencia bancaria.

## 2. Ciclo de Desarrollo Agéntico (Protocolo de Cierre Obligatorio)
Cada vez que se implemente cualquier cambio en `src/` o configuración:
1. Agregar o actualizar al menos una prueba de regresión en `src/engine/__tests__/reconciliation.test.ts`.
2. Ejecutar `npm.cmd run verify:release` y confirmar:
   - 100 % de los tests en Vitest en verde.
   - `tsc -b && vite build` sin errores.
   - `dist/index.html` verificado con rutas relativas `./assets/...`.
   - `conciliacion-bancaria-deploy.zip` regenerado y sincronizado.
3. No dar por cerrada ninguna tarea si falla cualquiera de los 4 puntos anteriores.
