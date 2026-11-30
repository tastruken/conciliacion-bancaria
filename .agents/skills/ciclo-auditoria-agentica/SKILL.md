---
name: ciclo-auditoria-agentica
description: >-
  Ejecuta un ciclo autónomo de ingeniería de software en 4 fases (Analiza Sistemas →
  Detecta Problemas → Propone Soluciones → Implementa Cambios y Verifica) usando
  orquestación multi-agente para auditar, corregir bugs, agregar tests y reconstruir
  el deploy automáticamente sin revisión manual paso a paso. Activar cuando el usuario
  pida ejecutar el ciclo agéntico, auditar y mejorar el sistema automáticamente, o
  continuar desarrollando el proyecto de forma autónoma.
---

# Ciclo de Auditoría y Desarrollo Agéntico (4 Fases)

Este skill implementa el bucle autónomo de ingeniería continua sobre este proyecto:

```text
  [1. ANALIZA SISTEMAS] ──▶ [2. DETECTA PROBLEMAS]
           ▲                          │
           │                          ▼
  [4. IMPLEMENTA CAMBIOS] ◀── [3. PROPONE SOLUCIONES]
```

## Cuándo usarlo
- Cuando el usuario pida *"corre el ciclo agéntico"*, *"audita y mejora automáticamente"*, *"termina de pulir esto de forma autónoma"* o indique un objetivo/backlog para resolver sin intervención manual intermedia.

## Procedimiento de Ejecución

### Opción A — Ejecución Orquestada Automática (Recomendada: `run_workflow`)
Ejecutar el script de orquestación multi-agente incluido en este skill usando la herramienta `run_workflow`:

- **ScriptPath**: `<workspace>/.agents/skills/ciclo-auditoria-agentica/scripts/agentic_loop.py`
- **Args** (JSON opcional):
  ```json
  {
    "goal": "Objetivo específico de esta iteración o 'Auditoría integral y mejora continua'",
    "max_cycles": 2,
    "min_severity": "medium"
  }
  ```

El script orquesta automáticamente:
1. **Fase 1 · Analiza Sistemas** (en paralelo con 3 agentes especialistas):
   - *Analista ETL & Normalización* (`src/utils/normalizers.ts`, `src/utils/excelParser.ts`)
   - *Analista Motor de Pareo* (`src/engine/matcher.ts`, `src/engine/fuzzy.ts`)
   - *Analista UI, Exportación & Deploy* (`src/components/*`, `src/utils/excelExporter.ts`, `vite.config.ts`)
2. **Fase 2 · Detecta Problemas**:
   - Consolida y deduplica los hallazgos con severidad (`critical`, `high`, `medium`, `low`), archivo y evidencia concreta.
   - Si no existen problemas en o sobre `min_severity`, detiene el bucle limpiamente (convergencia alcanzada).
3. **Fase 3 · Propone Soluciones**:
   - Un *Arquitecto de Soluciones* define el plan mínimo y seguro respetando [AGENTS.md](../../../AGENTS.md), indicando archivos a modificar y pruebas de regresión exactas.
4. **Fase 4 · Implementa Cambios y Verifica**:
   - Un *Ingeniero Implementador* aplica los parches, agrega los tests en `src/engine/__tests__/reconciliation.test.ts` y ejecuta `npm.cmd run verify:release` (tests + TypeScript + Vite build + auditoría de rutas relativas `./assets/` + regeneración de `conciliacion-bancaria-deploy.zip`).
   - El bucle vuelve a **Fase 1** en el ciclo siguiente para re-auditar los cambios hasta alcanzar `0` hallazgos críticos/altos o completar `max_cycles`.

### Opción B — Respaldo con Subagentes Directos
Si `run_workflow` no estuviera disponible en el entorno actual, ejecutar exactamente las mismas 4 fases delegando:
1. 3 subagentes `research` en paralelo para **Analizar Sistemas y Detectar Problemas**.
2. Síntesis y diseño de **Soluciones** en el agente principal.
3. Implementación + `npm.cmd run verify:release` + re-verificación hasta cerrar sin hallazgos críticos/altos.

## Criterio de Terminación (Definition of Done)
El ciclo solo reporta éxito cuando:
- `npm.cmd run verify:release` finaliza con código `0` (todos los tests Vitest en verde, `tsc -b && vite build` sin errores, `dist/index.html` con rutas relativas `./assets/`, y `conciliacion-bancaria-deploy.zip` actualizado).
- No quedan hallazgos de severidad `critical` o `high` abiertos.
