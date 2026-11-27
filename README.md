# Conciliación Bancaria Automática (Condominios & Edificios Chile)

Sistema de conciliación bancaria inteligente multi-origen diseñado para condominios chilenos. Convierte cartolas crudas (Banco de Chile, Santander, BCI) y reportes de ERPs (Comunidad Feliz, Edifito, Kastor) a un estándar único canónico mediante SheetJS, agrupando cuotas prorrateadas y ejecutando un motor de conciliación en cascada de 4 niveles.

## Estructura del Proyecto

```
conciliacion-bancaria/
├── public/
│   └── templates/                    # Accesibles vía URL directa en el navegador (/templates/...)
│       ├── plantilla_banco_estandar.xlsx
│       └── plantilla_egresos_estandar.xlsx
└── src/
    ├── adapters/                     # Entrada y Salida de archivos (SheetJS)
    │   ├── profiles.ts               # Diccionario de perfiles (Banco de Chile, Santander, CF)
    │   ├── excelProcessor.ts         # Detección inteligente de cabeceras y lectura cruda
    │   ├── normalizers.ts            # Normalización canónica + validador de continuidad de saldos
    │   └── excelExporter.ts          # Generador del Excel final de auditoría multi-hoja
    ├── engine/                       # Motor de Conciliación Automática
    │   ├── folioAggregator.ts        # Agrupa folios prorrateados (cuotas) antes del match
    │   ├── cascadeEngine.ts          # Orquestador del pipeline en cascada de 4 niveles
    │   ├── matchers/
    │   │   ├── level0Exceptions.ts   # DAPs, cheques devueltos, comisiones
    │   │   ├── level1Exact.ts        # Match 1:1 (Monto + fuzzy name + ventana 35 días)
    │   │   ├── level2Grouped.ts      # Match 1:N (cuotas o múltiples folios) y N:1
    │   │   └── level3Refunds.ts      # Reembolsos al administrador por monto exacto
    │   └── textSimilarity.ts         # Limpieza de glosas ("TRASPASO A:") y Levenshtein
    ├── models/
    │   └── schema.ts                 # Interfaces TS (JSON Canónico) y modelos relacionales
    └── ui/
        ├── FileUploaderZone.tsx      # Drag & Drop con auto-detección y alerta de saldos
        ├── SplitScreenTable.tsx      # Mesa Banco vs ERP con match manual interactivo
        └── AuditSummaryView.tsx      # Dashboard comparativo mensual y botón de descarga
```

## Ventajas Clave de esta Arquitectura

1. **`public/templates/` desacoplado de la compilación:** Evita que Webpack / Turbopack intenten procesar los binarios `.xlsx` y permite descargas HTML nativas: `<a href="/templates/plantilla_banco_estandar.xlsx" download>`.
2. **`excelExporter.ts` dedicado:** Mantiene los componentes React ligeros mientras gestiona la construcción de libros multi-hoja (`MATCH CHECK`, `RESUMEN`, `HUÉRFANOS BANCO`, `HUÉRFANOS ERP`, `FONDO RESERVA`).
3. **`folioAggregator.ts` para prorrateos:** Maneja la discrepancia clásica de Comunidad Feliz (ej. 1.018 filas de cuotas correspondientes a 863 folios únicos), permitiendo contrastar tanto el gasto consolidado como sus mensualidades individuales.
