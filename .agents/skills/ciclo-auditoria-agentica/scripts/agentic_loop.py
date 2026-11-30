"""
Orquestador Agéntico en 4 Fases para Antigravity (`run_workflow`):
  1. ANALIZA SISTEMAS (3 analistas especialistas en paralelo)
  2. DETECTA PROBLEMAS (consolidación y priorización con schema JSON)
  3. PROPONE SOLUCIONES (diseño técnico respetando AGENTS.md)
  4. IMPLEMENTA CAMBIOS Y VERIFICA (parches + tests + `npm.cmd run verify:release`)

Se repite automáticamente hasta lograr 0 hallazgos accionables o alcanzar `max_cycles`.
"""

import json

goal = args.get("goal", "Auditoría integral de calidad, precisión del motor, UI y deploy")
max_cycles = int(args.get("max_cycles", 2))
min_severity = args.get("min_severity", "high")  # "critical" | "high" | "medium"

SEVERITY_RANK = {"critical": 3, "high": 2, "medium": 1, "low": 0}
min_rank = SEVERITY_RANK.get(min_severity, 2)

FINDINGS_SCHEMA = {
    "type": "object",
    "properties": {
        "area": {"type": "string"},
        "findings": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "severity": {"type": "string", "enum": ["critical", "high", "medium", "low"]},
                    "file": {"type": "string"},
                    "title": {"type": "string"},
                    "evidence": {"type": "string"},
                    "impact": {"type": "string"},
                },
                "required": ["id", "severity", "file", "title", "evidence", "impact"],
            },
        },
    },
    "required": ["area", "findings"],
}

PLAN_SCHEMA = {
    "type": "object",
    "properties": {
        "should_implement": {"type": "boolean"},
        "summary": {"type": "string"},
        "tasks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "finding_id": {"type": "string"},
                    "files": {"type": "array", "items": {"type": "string"}},
                    "solution": {"type": "string"},
                    "regression_test": {"type": "string"},
                },
                "required": ["finding_id", "files", "solution", "regression_test"],
            },
        },
    },
    "required": ["should_implement", "summary", "tasks"],
}

IMPL_SCHEMA = {
    "type": "object",
    "properties": {
        "success": {"type": "boolean"},
        "files_changed": {"type": "array", "items": {"type": "string"}},
        "tests_passed": {"type": "string"},
        "verify_release_ok": {"type": "boolean"},
        "notes": {"type": "string"},
    },
    "required": ["success", "files_changed", "tests_passed", "verify_release_ok", "notes"],
}

AUDIT_TARGETS = [
    {
        "area": "ETL y Normalización",
        "files": "src/utils/normalizers.ts, src/utils/excelParser.ts, src/types/reconciliation.ts",
        "focus": "Parseo de montos CLP, fechas chilenas y DD/MM sin año, descarte estricto de abonos/saldos/anulados/reversas, filas sin fecha, clasificación 3 niveles y chips Mixto.",
    },
    {
        "area": "Motor de Pareo y Fuzzy Matching",
        "files": "src/engine/matcher.ts, src/engine/fuzzy.ts, src/engine/__tests__/reconciliation.test.ts",
        "focus": "Precisión 1:1 (anti-colisión, arrastre 1-10 Ene), 1:N (fecha exacta, mismo Folio, proveedor único 2D-1, compuesto 2D-2), N:1 topes TEF, pasada anual 1D, rendimiento y falsos positivos.",
    },
    {
        "area": "UI, Exportación Excel y Deploy",
        "files": "src/App.tsx, src/components/*, src/utils/excelExporter.ts, vite.config.ts, package.json",
        "focus": "Consistencia visual/contable entre pestañas, mesa manual N:M, reporte Fondo de Reserva + Otros Fondos, exportación Excel 8 hojas sin fechas ficticias, rutas relativas base: './' y privacidad 100% local.",
    },
]

cycle_history = []

for cycle in range(1, max_cycles + 1):
    # =========================================================================
    # FASE 1: ANALIZA SISTEMAS (Fan-out paralelo por subsistema)
    # =========================================================================
    phase(f"Ciclo {cycle}/{max_cycles} · 1. Analiza Sistemas")
    log(f"Iniciando ciclo {cycle} con objetivo: {goal}")

    raw_reports = await parallel(
        AUDIT_TARGETS,
        lambda t: agent(
            f"""Eres un auditor técnico senior de software financiero (conciliación bancaria en Chile).
Objetivo de esta iteración: {goal}
Lee AGENTS.md y analiza exclusivamente el área '{t["area"]}':
Archivos: {t["files"]}
Foco de revisión: {t["focus"]}

Busca únicamente problemas REALES (bugs, falsos positivos, bordes rotos, regresiones, inconsistencias contables o de deploy).
No inventes hallazgos cosméticos. Si el área está limpia, devuelve `findings: []`.""",
            schema=FINDINGS_SCHEMA,
            role=f"Analista {t['area']}",
            type_name="research",
        ),
    )

    # =========================================================================
    # FASE 2: DETECTA PROBLEMAS (Consolidación y filtro por severidad)
    # =========================================================================
    phase(f"Ciclo {cycle}/{max_cycles} · 2. Detecta Problemas")
    all_findings = []
    for rep in raw_reports:
        for f in rep.get("findings", []):
            f["area"] = rep.get("area", "General")
            all_findings.append(f)

    actionable = [
        f for f in all_findings if SEVERITY_RANK.get(f["severity"], 0) >= min_rank
    ]
    log(
        f"Hallazgos totales: {len(all_findings)} | Accionables (>= {min_severity}): {len(actionable)}"
    )

    if not actionable:
        log(f"Convergencia alcanzada en ciclo {cycle}: 0 problemas >= {min_severity}.")
        cycle_history.append(
            {"cycle": cycle, "actionable": 0, "status": "clean"}
        )
        break

    # =========================================================================
    # FASE 3: PROPONE SOLUCIONES
    # =========================================================================
    phase(f"Ciclo {cycle}/{max_cycles} · 3. Propone Soluciones")
    plan = await agent(
        f"""Eres el Arquitecto de Soluciones de este repositorio.
Lee AGENTS.md para respetar todas las invariantes del proyecto.
Objetivo: {goal}
Hallazgos detectados en la Fase 2:
{json.dumps(actionable, ensure_ascii=False, indent=2)}

Descarta falsos positivos si alguno no es un problema real. Para los problemas válidos,
propón soluciones mínimas, limpias y seguras, especificando qué archivos tocar y qué
test de regresión exacto agregar en src/engine/__tests__/reconciliation.test.ts.""",
        schema=PLAN_SCHEMA,
        role="Arquitecto de Soluciones",
        type_name="research",
    )

    log(f"Plan propuesto: {plan['summary']} ({len(plan['tasks'])} tareas)")

    if not plan["should_implement"] or len(plan["tasks"]) == 0:
        log("El arquitecto determinó que no hay cambios necesarios.")
        cycle_history.append(
            {"cycle": cycle, "actionable": len(actionable), "status": "no_changes_needed"}
        )
        break

    # =========================================================================
    # FASE 4: IMPLEMENTA CAMBIOS Y VERIFICA
    # =========================================================================
    phase(f"Ciclo {cycle}/{max_cycles} · 4. Implementa Cambios")
    impl = await agent(
        f"""Eres el Ingeniero Implementador autónomo.
Sigue estrictamente AGENTS.md y ejecuta el siguiente plan aprobado:
{json.dumps(plan, ensure_ascii=False, indent=2)}

Pasos obligatorios:
1. Aplica los cambios mínimos y precisos en los archivos indicados.
2. Agrega las pruebas de regresión en src/engine/__tests__/reconciliation.test.ts.
3. Ejecuta `npm.cmd run verify:release` y verifica que:
   - Todos los tests de Vitest pasen.
   - `tsc -b && vite build` compile sin errores.
   - `dist/index.html` use rutas relativas `./assets/`.
   - `conciliacion-bancaria-deploy.zip` quede actualizado.
4. Si algo falla, corrígelo antes de terminar.""",
        schema=IMPL_SCHEMA,
        role="Ingeniero Implementador",
        type_name="self",
    )

    log(
        f"Ciclo {cycle} implementado: success={impl['success']}, verify_release_ok={impl['verify_release_ok']}, archivos={impl['files_changed']}"
    )
    cycle_history.append(
        {
            "cycle": cycle,
            "actionable": len(actionable),
            "implemented": impl["files_changed"],
            "verify_release_ok": impl["verify_release_ok"],
            "notes": impl["notes"],
        }
    )

    if not impl["verify_release_ok"]:
        log("Deteniendo bucle porque verify:release no quedó en verde.")
        break

print(json.dumps({"goal": goal, "cycles": cycle_history}, ensure_ascii=False, indent=2))
