# Conciliación Bancaria · Auditoría Cargos vs ComunidadFeliz

Aplicación web 100% local (React + TypeScript + Tailwind + SheetJS) para auditar el **100 % de los cargos bancarios** de los 12 meses (enero a diciembre) contra los informes de **Movimientos de Egreso de ComunidadFeliz**, incluyendo reporte patrimonial independiente de **Fondo de Reserva**.

## Cómo ejecutar

```bash
npm install
npm run dev
```

Luego abre `http://localhost:5173` en tu navegador. Ningún dato financiero se envía a servidores externos: todo se procesa localmente en el navegador.

## Pipeline implementado

1. **Ingesta y Consolidación (ETL)**:
   - **Cartolas Bancarias**: acepta 1 Excel con 12 hojas (Ene–Dic) o múltiples archivos mensuales. Descarta automáticamente **Abonos**, **Saldos** y filas de totales; conserva solo **Cargos**.
   - **Egresos ComunidadFeliz**: consolida los 12 meses preservando todas las columnas originales e inicializa la columna `N° Cartola = NULL`.
   - Detección automática de encabezados y mapeo manual editable para cualquier banco chileno.
2. **Motor de Pareo en 2 Niveles**:
   - **Nivel 1 (Exacto 1:1)**: busca por mes + monto exacto, con desempate inteligente mediante *fuzzy matching* de glosa bancaria vs concepto/proveedor y cercanía de fecha.
   - **Nivel 2 (Agrupado 1:N · Subset Sum)**: para cargos masivos/nóminas (ej. $20.000.000 en una fecha = 5 egresos del mismo día), encuentra el subconjunto exacto cuya suma iguala al cargo y asigna el mismo `N° Cartola` a todas las partidas involucradas.
3. **Auditoría de Excepciones y Conciliación Manual**:
   - Separa **Cargos Huérfanos** (banco sin respaldo CF) y **Egresos Pendientes** (`N° Cartola = NULL`) con mesa de vinculación manual 1:1 y 1:N.
4. **Reporte Patrimonial — Fondo de Reserva & Exportación Excel**:
   - Listado independiente de cargos conciliados ejecutados contra **Fondo de Reserva** (patrimonio, fuera de prorrateo de gastos comunes operacionales).
   - Exportación de libro Excel completo de 7 hojas (`Resumen Auditoria`, `Consolidado Pareado`, `Egresos CF + N° Cartola`, `Cargos Bancarios`, `Cargos Huerfanos`, `Egresos Pendientes` y `Fondo de Reserva`).
