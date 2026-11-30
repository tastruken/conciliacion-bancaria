import {
  AuditSummary,
  BankCharge,
  CfExpense,
  MatchGroup,
  MatchType,
  MatchingConfig,
  MonthlyAuditRow,
  ReconciliationResult,
} from '../types/reconciliation';
import {
  daysBetween,
  formatClp,
  formatDateCl,
  getMonthName,
  isEarlyJanuaryCarryoverDate,
  normalizeHeader,
} from '../utils/normalizers';
import { computeGlosaSimilarity, tokenizeBankingText } from './fuzzy';

function resetCargo(c: BankCharge): BankCharge {
  return {
    ...c,
    status: 'huerfano',
    matchType: null,
    matchId: null,
    matchedEgresoIds: [],
    confidence: 0,
    matchNotes: '',
  };
}

function resetEgreso(e: CfExpense): CfExpense {
  return {
    ...e,
    numeroCartola: null,
    status: 'pendiente',
    matchType: null,
    matchId: null,
    matchedCargoIds: [],
    confidence: 0,
    matchNotes: '',
  };
}

/**
 * Distinguishes nominal bank charges carrying a specific payee name (e.g. "TRASPASO A:Alberto Uranga",
 * "TEF JUAN EDUARDO BELTRAN") from generic bank labels ("Pago Servicio en Internet", "CHEQUE PAGADO POR CAJA").
 */
export function isNominalBankGlosa(glosa: string): boolean {
  const norm = normalizeHeader(glosa);
  if (!norm) return false;

  const genericPrefixes = [
    'pago servicio en internet',
    'cheque pagado por caja',
    'cheque depositado',
    'cargo por captaciones',
    'pago instituciones previsionales',
    'pago en sii',
    'pago en tesoreria',
    'comision mensual',
    'comision mantencion',
    'cargo automatico',
  ];
  if (genericPrefixes.some((p) => norm.startsWith(p))) return false;

  if (
    norm.startsWith('traspaso a') ||
    norm.startsWith('tef ') ||
    norm.startsWith('trf ') ||
    norm.startsWith('transferencia ') ||
    norm.startsWith('pac ')
  ) {
    return tokenizeBankingText(glosa).length >= 1;
  }

  return tokenizeBankingText(glosa).length >= 2;
}

function isRoundRepetitiveAmount(monto: number): boolean {
  return monto <= 500_000 && monto % 5_000 === 0;
}

function getDayOfMonth(iso: string): number {
  const parts = iso.split('-');
  return parts.length === 3 ? Number(parts[2]) || 15 : 15;
}

interface SubsetItem {
  monto: number;
  dayDiff: number;
  fuzzy: number;
}

interface CandidateSubset {
  indices: number[];
  score: number;
  maxDayDiff: number;
  avgFuzzy: number;
  diff: number;
}

/**
 * Generic Branch-and-Bound Subset Sum solver to find k >= 2 items summing to targetAmount
 * (within optional roundingToleranceClp, always strongly prioritizing exact diff === 0).
 */
function findExactSubsets<T extends SubsetItem>(
  candidates: T[],
  targetAmount: number,
  maxSubsetSize: number,
  roundingTolerance = 0,
  maxSolutions = 6,
  maxNodes = 160_000
): CandidateSubset[] {
  const indexed = candidates
    .map((item, origIdx) => ({ item, origIdx }))
    .filter((x) => x.item.monto > 0 && x.item.monto < targetAmount + roundingTolerance)
    .sort((a, b) => b.item.monto - a.item.monto);

  const n = indexed.length;
  if (n < 2) return [];

  const suffixSum = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixSum[i] = suffixSum[i + 1] + indexed[i].item.monto;
  }

  if (suffixSum[0] + roundingTolerance < targetAmount) return [];

  const solutions: CandidateSubset[] = [];
  const current: number[] = [];
  let visitedNodes = 0;

  function dfs(startIdx: number, remaining: number) {
    if (solutions.length >= maxSolutions || visitedNodes >= maxNodes) return;

    if (Math.abs(remaining) <= roundingTolerance && current.length >= 2) {
      let maxDayDiff = 0;
      let fuzzySum = 0;
      for (const idx of current) {
        maxDayDiff = Math.max(maxDayDiff, indexed[idx].item.dayDiff);
        fuzzySum += indexed[idx].item.fuzzy;
      }
      const avgFuzzy = fuzzySum / current.length;
      const exactBonus = remaining === 0 ? 50 : -Math.abs(remaining) * 5;
      const score =
        exactBonus +
        (maxDayDiff === 0 ? 100 : Math.max(0, 75 - maxDayDiff * 12)) +
        avgFuzzy * 35 -
        current.length * 0.5;
      solutions.push({
        indices: current.map((idx) => indexed[idx].origIdx),
        score,
        maxDayDiff,
        avgFuzzy,
        diff: remaining,
      });
      if (remaining === 0) return;
    }

    if (startIdx >= n || current.length >= maxSubsetSize) return;
    if (remaining < -roundingTolerance) return;
    if (suffixSum[startIdx] + roundingTolerance < remaining) return;

    for (let i = startIdx; i < n; i++) {
      visitedNodes++;
      if (visitedNodes >= maxNodes || solutions.length >= maxSolutions) return;

      const amt = indexed[i].item.monto;
      if (amt > remaining + roundingTolerance) continue;
      if (suffixSum[i] + roundingTolerance < remaining) break;

      current.push(i);
      dfs(i + 1, remaining - amt);
      current.pop();
    }
  }

  dfs(0, targetAmount);
  return solutions.sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff) || b.score - a.score);
}

function joinUniqueCartolas(cargos: BankCharge[]): string {
  const unique = Array.from(new Set(cargos.map((c) => c.numeroCartola).filter(Boolean)));
  return unique.join(', ');
}

/**
 * Enhanced multi-level automated bank reconciliation engine:
 * - Nivel 1A: Unique 1:1 exact matches (blocks nominal-glosa zero-similarity collisions!)
 * - Nivel 1B/1C: Global scored Fuzzy+Date 1:1 (same month -> cross-month / devengado M -> M+1)
 * - Nivel 2A/2B (1:N): Exact-date Subset Sum (0d -> ±2d)
 * - Nivel 2C (1:N por Folio): Groups multi-row installments sharing the same CF Folio!
 * - Nivel 2D (1:N sin fecha exacta): Subset Sum by payee fuzzy match + same-provider compound folios (e.g. Enel Torre A + Piscina)!
 * - Nivel 2 Inverso (N:1): Split TEF charges -> 1 CF egreso (exact + optional small rounding tolerance)
 * - Nivel 1D (Desfase > 1 mes): Delayed checks / invoices cashed months later (any month e.mes <= cargo.mes)
 */
export function runReconciliation(
  inputCargos: BankCharge[],
  inputEgresos: CfExpense[],
  config: MatchingConfig
): ReconciliationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const cargos = inputCargos.map(resetCargo);
  const egresos = inputEgresos.map(resetEgreso);
  const matches: MatchGroup[] = [];

  const matchedCargoIds = new Set<string>();
  const matchedEgresoIds = new Set<string>();
  let matchSeq = 1;

  const commitMatch = (
    matchedCargos: BankCharge[],
    matchedEgresos: CfExpense[],
    type: MatchType,
    confidence: number,
    reason: string
  ) => {
    const matchId = `M-${String(matchSeq++).padStart(4, '0')}`;
    const cargoIds = matchedCargos.map((c) => c.id);
    const egresoIds = matchedEgresos.map((e) => e.id);
    const cargosSuma = matchedCargos.reduce((acc, c) => acc + c.monto, 0);
    const egresosSuma = matchedEgresos.reduce((acc, e) => acc + e.monto, 0);
    const combinedCartola = joinUniqueCartolas(matchedCargos);
    const primaryCargo = matchedCargos[0];

    for (const cargo of matchedCargos) {
      cargo.status = 'conciliado';
      cargo.matchType = type;
      cargo.matchId = matchId;
      cargo.matchedEgresoIds = egresoIds;
      cargo.confidence = Math.round(confidence);
      cargo.matchNotes = reason;
      matchedCargoIds.add(cargo.id);
    }

    for (const egreso of matchedEgresos) {
      egreso.numeroCartola = combinedCartola;
      egreso.status = 'conciliado';
      egreso.matchType = type;
      egreso.matchId = matchId;
      egreso.matchedCargoIds = cargoIds;
      egreso.confidence = Math.round(confidence);
      egreso.matchNotes = reason;
      matchedEgresoIds.add(egreso.id);
    }

    matches.push({
      id: matchId,
      type,
      cargoIds,
      egresoIds,
      numeroCartola: combinedCartola,
      mes: primaryCargo.mes,
      fechaCargo: primaryCargo.fecha,
      cargoMonto: cargosSuma,
      egresosSuma,
      diferencia: cargosSuma - egresosSuma,
      confidence: Math.round(confidence),
      reason,
    });
  };

  // =========================================================================
  // NIVEL 1 — PAREO EXACTO 1:1 (Mes + Monto exacto + Desempate Glosa/Fecha)
  // =========================================================================

  const egresosByMonto = new Map<number, CfExpense[]>();
  for (const e of egresos) {
    const list = egresosByMonto.get(e.monto) ?? [];
    list.push(e);
    egresosByMonto.set(e.monto, list);
  }

  const getLevel1Candidates = (cargo: BankCharge, crossMonthMode = false): CfExpense[] => {
    const sameMonto = egresosByMonto.get(cargo.monto);
    if (!sameMonto) return [];

    return sameMonto.filter((e) => {
      if (matchedEgresoIds.has(e.id)) return false;

      if (crossMonthMode) {
        if (e.hasExactDate) {
          return daysBetween(cargo.fecha, e.fechaGiro) <= config.crossMonthWindowDays;
        }
        const monthDiff = cargo.mes - e.mes;
        return monthDiff === 1 || monthDiff === -1;
      }

      if (config.level1Scope === 'same_month' || !e.hasExactDate) {
        return e.mes === cargo.mes;
      }
      return daysBetween(cargo.fecha, e.fechaGiro) <= config.level1WindowDays;
    });
  };

  const sortedCargos = [...cargos].sort((a, b) => a.fecha.localeCompare(b.fecha));

  // Phase 1A: Unambiguous unique 1:1 pairs
  // Guard (Fix 2): Do NOT blindly lock nominal glosas with fuzzyScore === 0 in Phase 1A!
  const cargoCandidateMap = new Map<string, CfExpense[]>();
  const egresoClaimCount = new Map<string, number>();

  for (const cargo of sortedCargos) {
    const cands = getLevel1Candidates(cargo, false);
    cargoCandidateMap.set(cargo.id, cands);
    for (const c of cands) {
      egresoClaimCount.set(c.id, (egresoClaimCount.get(c.id) ?? 0) + 1);
    }
  }

  for (const cargo of sortedCargos) {
    const cands = cargoCandidateMap.get(cargo.id) ?? [];
    if (cands.length === 1 && (egresoClaimCount.get(cands[0].id) ?? 0) === 1) {
      const egreso = cands[0];
      const dayDiff = egreso.hasExactDate ? daysBetween(cargo.fecha, egreso.fechaGiro) : 0;
      const fuzzy = config.useFuzzyGlosa
        ? computeGlosaSimilarity(cargo.glosa, `${egreso.concepto} ${egreso.proveedor}`)
        : { score: 0, matchedTokens: [] };

      const nominal = isNominalBankGlosa(cargo.glosa);
      if (config.useFuzzyGlosa && nominal && fuzzy.score === 0) {
        // Defer zero-similarity nominal matches out of Phase 1A to prevent false payee collisions
        continue;
      }

      const confidence = Math.min(
        100,
        92 + (dayDiff === 0 ? 5 : dayDiff <= 3 ? 3 : 0) + Math.round(fuzzy.score * 5)
      );

      const glosaHint =
        fuzzy.matchedTokens.length > 0
          ? ` · Glosa coincide (${fuzzy.matchedTokens.slice(0, 3).join(', ')})`
          : '';
      const dateHint = !egreso.hasExactDate
        ? 'mismo mes'
        : dayDiff === 0
        ? 'misma fecha'
        : `Δ ${dayDiff}d`;

      commitMatch(
        [cargo],
        [egreso],
        '1:1',
        confidence,
        `Exacto 1:1 único en ${getMonthName(cargo.mes)} (${dateHint})${glosaHint}`
      );
    }
  }

  // Phase 1B & 1C: Scored global 1:1 tie-break + optional cross-month fallback
  interface ScoredPair {
    cargo: BankCharge;
    egreso: CfExpense;
    score: number;
    fuzzyScore: number;
    matchedTokens: string[];
    dayDiff: number;
    isNominal: boolean;
  }

  const runScored1to1Pass = (crossMonthMode: boolean) => {
    const pairs: ScoredPair[] = [];

    for (const cargo of sortedCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;
      const cands = getLevel1Candidates(cargo, crossMonthMode);
      const nominal = isNominalBankGlosa(cargo.glosa);
      const earlyJan = isEarlyJanuaryCarryoverDate(cargo.fecha);
      const roundAmt = isRoundRepetitiveAmount(cargo.monto);

      for (const egreso of cands) {
        const dayDiff = egreso.hasExactDate ? daysBetween(cargo.fecha, egreso.fechaGiro) : 0;
        const fuzzy = config.useFuzzyGlosa
          ? computeGlosaSimilarity(cargo.glosa, `${egreso.concepto} ${egreso.proveedor}`)
          : { score: 0, matchedTokens: [] };

        // Fix 2: Block blind nominal zero-similarity matches on round amounts, early Jan carryover, or cross-month!
        if (config.useFuzzyGlosa && nominal && fuzzy.score === 0) {
          if (roundAmt || earlyJan || crossMonthMode) {
            continue;
          }
        }

        let timingPts: number;
        if (!egreso.hasExactDate) {
          if (crossMonthMode) {
            timingPts = cargo.mes === egreso.mes + 1 ? 22 : 6;
          } else {
            // In Jan month-only mode, prefer later-Jan bank charges over Jan 1-5 (likely Dec prior-year carryover!)
            timingPts = cargo.mes === 1 && getDayOfMonth(cargo.fecha) <= 5 ? 5 : 22;
          }
        } else {
          timingPts = Math.max(0, 30 - dayDiff * 2.5);
        }

        const fuzzyPts = fuzzy.score * 75;
        const zeroNominalPenalty = config.useFuzzyGlosa && nominal && fuzzy.score === 0 ? -40 : 0;
        const totalScore = fuzzyPts + timingPts + zeroNominalPenalty;

        pairs.push({
          cargo,
          egreso,
          score: totalScore,
          fuzzyScore: fuzzy.score,
          matchedTokens: fuzzy.matchedTokens,
          dayDiff,
          isNominal: nominal,
        });
      }
    }

    pairs.sort((a, b) => b.score - a.score || a.dayDiff - b.dayDiff);

    for (const pair of pairs) {
      if (matchedCargoIds.has(pair.cargo.id) || matchedEgresoIds.has(pair.egreso.id)) {
        continue;
      }

      const confidence = Math.min(
        99,
        Math.max(
          68,
          Math.round(
            75 +
              pair.fuzzyScore * 20 +
              (pair.dayDiff === 0 ? 5 : pair.dayDiff <= 3 ? 2 : 0) -
              (crossMonthMode ? 5 : 0) -
              (pair.isNominal && pair.fuzzyScore === 0 ? 12 : 0)
          )
        )
      );

      const glosaPart =
        pair.matchedTokens.length > 0
          ? `Glosa: "${pair.matchedTokens.slice(0, 3).join(', ')}" (${Math.round(
              pair.fuzzyScore * 100
            )}%)`
          : !pair.egreso.hasExactDate
          ? crossMonthMode
            ? `Devengado ${getMonthName(pair.egreso.mes)} → pagado ${getMonthName(pair.cargo.mes)}`
            : `Mismo mes (${getMonthName(pair.cargo.mes)})`
          : `Cercanía de fecha (Δ ${pair.dayDiff}d)`;

      const prefix = crossMonthMode ? 'Exacto 1:1 cruce de mes' : 'Exacto 1:1';
      commitMatch([pair.cargo], [pair.egreso], '1:1', confidence, `${prefix} · ${glosaPart}`);
    }
  };

  runScored1to1Pass(false);
  if (config.allowCrossMonthFallback) {
    runScored1to1Pass(true);
  }

  // =========================================================================
  // NIVEL 2 — PAREO AGRUPADO 1:N (SUBSET SUM)
  // 2A/2B: Con fecha exacta (0d -> ±2d)
  // 2C: Por mismo Folio (cuotas/torres del mismo Folio pagadas en 1 cargo!)
  // 2D-1: Sin fecha exacta por similitud de glosa/proveedor (±1 mes)
  // 2D-2: Sin fecha exacta por mismo Proveedor (ej. Pago Servicio en Internet = Enel Torre A + Piscina)
  // =========================================================================

  const runLevel2ExactDatePass = (toleranceDays: number, isFallbackPass: boolean) => {
    const remainingCargos = cargos
      .filter((c) => !matchedCargoIds.has(c.id))
      .sort((a, b) => b.monto - a.monto || a.fecha.localeCompare(b.fecha));

    for (const cargo of remainingCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;

      const dayCandidates = egresos
        .filter((e) => {
          if (matchedEgresoIds.has(e.id)) return false;
          if (!e.hasExactDate) return false;
          if (e.monto >= cargo.monto) return false;
          return daysBetween(cargo.fecha, e.fechaGiro) <= toleranceDays;
        })
        .map((e) => ({
          egreso: e,
          monto: e.monto,
          dayDiff: daysBetween(cargo.fecha, e.fechaGiro),
          fuzzy: config.useFuzzyGlosa
            ? computeGlosaSimilarity(cargo.glosa, `${e.concepto} ${e.proveedor}`).score
            : 0,
        }));

      if (dayCandidates.length < 2) continue;

      const subsets = findExactSubsets(
        dayCandidates,
        cargo.monto,
        config.level2MaxSubsetSize,
        0
      );

      if (subsets.length > 0) {
        const best = subsets[0];
        const chosenEgresos = best.indices.map((idx) => dayCandidates[idx].egreso);

        const sameDayLabel =
          best.maxDayDiff === 0
            ? `misma fecha (${formatDateCl(cargo.fecha)})`
            : `desfase ±${best.maxDayDiff}d (2ª pasada)`;

        const ambiguityPenalty = subsets.length > 1 ? 8 : 0;
        const fallbackPenalty = isFallbackPass ? 7 : 0;
        const confidence = Math.max(
          68,
          Math.min(
            98,
            95 - ambiguityPenalty - fallbackPenalty - best.maxDayDiff * 4 + Math.round(best.avgFuzzy * 5)
          )
        );

        const ambiguityNote =
          subsets.length > 1 ? ` · (${subsets.length} combinaciones, óptima elegida)` : '';

        commitMatch(
          [cargo],
          chosenEgresos,
          '1:N',
          confidence,
          `Agrupado 1:N (Subset Sum): ${chosenEgresos.length} egresos en ${sameDayLabel} suman ${formatClp(
            cargo.monto
          )}${ambiguityNote}`
        );
      }
    }
  };

  // Pasada 2C: Same-Folio multi-row grouping (works great for ComunidadFeliz installments/towers!)
  const runLevel2BySameFolio = () => {
    const remainingCargos = cargos
      .filter((c) => !matchedCargoIds.has(c.id))
      .sort((a, b) => b.monto - a.monto || a.fecha.localeCompare(b.fecha));

    // Pre-group unmatched CF egresos by normalized non-empty folio once (only folios with >= 2 egresos)
    const allByFolio = new Map<string, CfExpense[]>();
    for (const e of egresos) {
      if (matchedEgresoIds.has(e.id)) continue;
      const fKey = e.folio.trim();
      if (!fKey) continue;
      const arr = allByFolio.get(fKey) ?? [];
      arr.push(e);
      allByFolio.set(fKey, arr);
    }
    const folioGroups = Array.from(allByFolio.entries()).filter(([, g]) => g.length >= 2);

    for (const cargo of remainingCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;
      const nominal = isNominalBankGlosa(cargo.glosa);

      let bestFolioMatch: {
        folio: string;
        egresos: CfExpense[];
        avgFuzzy: number;
        diff: number;
      } | null = null;

      for (const [folio, rawGroup] of folioGroups) {
        const group = rawGroup.filter((e) => {
          if (matchedEgresoIds.has(e.id)) return false;
          const mDiff = cargo.mes - e.mes;
          // Folio can span multiple months (installments) or adjacent months
          return mDiff >= -1 && mDiff <= 4;
        });
        if (group.length < 2) continue;

        let groupSum = 0;
        for (const e of group) groupSum += e.monto;
        if (groupSum + config.roundingToleranceClp < cargo.monto) continue;

        const candidates = group.map((e) => ({
          egreso: e,
          monto: e.monto,
          dayDiff: Math.abs(cargo.mes - e.mes),
          fuzzy: computeGlosaSimilarity(cargo.glosa, `${e.concepto} ${e.proveedor}`).score,
        }));

        const subsets = findExactSubsets(
          candidates,
          cargo.monto,
          Math.min(12, group.length),
          config.roundingToleranceClp
        );
        if (subsets.length === 0) continue;

        const top = subsets[0];
        // Fix 1 (v3 audit): If bank glosa is nominal (TRASPASO A:...), ALWAYS require real glosa alignment (>= 0.25)
        // even when diff === 0, preventing cross-provider false positives on same-folio amounts!
        if (config.useFuzzyGlosa && nominal && top.avgFuzzy < 0.25) continue;

        const chosen = top.indices.map((i) => candidates[i].egreso);
        const isBetter =
          !bestFolioMatch ||
          Math.abs(top.diff) < Math.abs(bestFolioMatch.diff) ||
          (Math.abs(top.diff) === Math.abs(bestFolioMatch.diff) &&
            top.avgFuzzy > bestFolioMatch.avgFuzzy);

        if (isBetter) {
          bestFolioMatch = {
            folio,
            egresos: chosen,
            avgFuzzy: top.avgFuzzy,
            diff: top.diff,
          };
        }
      }

      if (bestFolioMatch) {
        const diffNote =
          bestFolioMatch.diff === 0
            ? 'exacto'
            : `ajuste redondeo ${formatClp(bestFolioMatch.diff)}`;
        commitMatch(
          [cargo],
          bestFolioMatch.egresos,
          '1:N',
          Math.min(97, Math.round(88 + bestFolioMatch.avgFuzzy * 9 - Math.abs(bestFolioMatch.diff))),
          `Agrupado 1:N por mismo Folio ${bestFolioMatch.folio}: ${bestFolioMatch.egresos.length} cuotas suman ${formatClp(
            cargo.monto
          )} (${diffNote})`
        );
      }
    }
  };

  // Pasada 2D-1: Month-only CF 1:N Subset Sum restricted to a SINGLE provider per transfer (Fix 2 v3 audit!)
  // A bank transfer "TRASPASO A:<Proveedor X>" never pays 3-4 unrelated providers at once.
  const runLevel2MonthOnlyByGlosa = () => {
    const remainingCargos = cargos
      .filter((c) => !matchedCargoIds.has(c.id))
      .sort((a, b) => b.monto - a.monto || a.fecha.localeCompare(b.fecha));

    for (const cargo of remainingCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;

      const byProvider = new Map<
        string,
        { egreso: CfExpense; monto: number; dayDiff: number; fuzzy: number }[]
      >();

      for (const e of egresos) {
        if (matchedEgresoIds.has(e.id)) continue;
        if (e.hasExactDate) continue;
        if (e.monto >= cargo.monto + config.roundingToleranceClp) continue;
        const mDiff = cargo.mes - e.mes;
        if (!(mDiff === 0 || (config.allowCrossMonthFallback && (mDiff === 1 || mDiff === -1)))) {
          continue;
        }

        const provKey = normalizeHeader(e.proveedor);
        if (!provKey) continue;

        const fuzzy = computeGlosaSimilarity(cargo.glosa, `${e.concepto} ${e.proveedor}`).score;
        if (fuzzy < 0.25) continue;

        const list = byProvider.get(provKey) ?? [];
        list.push({
          egreso: e,
          monto: e.monto,
          dayDiff: Math.abs(cargo.mes - e.mes),
          fuzzy,
        });
        byProvider.set(provKey, list);
      }

      let bestMatch: {
        egresos: CfExpense[];
        avgFuzzy: number;
        diff: number;
        provider: string;
      } | null = null;

      for (const [, group] of byProvider.entries()) {
        if (group.length < 2) continue;

        const subsets = findExactSubsets(
          group,
          cargo.monto,
          Math.min(8, config.level2MaxSubsetSize),
          config.roundingToleranceClp
        );
        if (subsets.length === 0) continue;

        const top = subsets[0];
        const chosen = top.indices.map((idx) => group[idx].egreso);
        const isBetter =
          !bestMatch ||
          Math.abs(top.diff) < Math.abs(bestMatch.diff) ||
          (Math.abs(top.diff) === Math.abs(bestMatch.diff) &&
            top.avgFuzzy > bestMatch.avgFuzzy);

        if (isBetter) {
          bestMatch = {
            egresos: chosen,
            avgFuzzy: top.avgFuzzy,
            diff: top.diff,
            provider: chosen[0].proveedor,
          };
        }
      }

      if (bestMatch) {
        const diffNote =
          bestMatch.diff === 0 ? '' : ` · redondeo ${formatClp(bestMatch.diff)}`;
        commitMatch(
          [cargo],
          bestMatch.egresos,
          '1:N',
          Math.max(
            78,
            Math.min(96, Math.round(85 + bestMatch.avgFuzzy * 12 - Math.abs(bestMatch.diff)))
          ),
          `Agrupado 1:N por proveedor (${bestMatch.provider}): ${bestMatch.egresos.length} egresos suman ${formatClp(
            cargo.monto
          )}${diffNote}`
        );
      }
    }
  };

  // Pasada 2D-2: Same-provider compound payments for generic bank glosas (e.g. "Pago Servicio en Internet" = Enel Torre A + Enel Piscina!)
  const runLevel2SameProviderCompound = () => {
    const remainingCargos = cargos
      .filter((c) => !matchedCargoIds.has(c.id))
      .sort((a, b) => b.monto - a.monto || a.fecha.localeCompare(b.fecha));

    for (const cargo of remainingCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;
      // Avoid blindly matching nominal glosas to unrelated providers here (2D-1 already handled nominal glosas!)
      if (isNominalBankGlosa(cargo.glosa)) continue;

      const byProvider = new Map<string, CfExpense[]>();
      for (const e of egresos) {
        if (matchedEgresoIds.has(e.id)) continue;
        if (e.hasExactDate) continue;
        if (e.monto >= cargo.monto + config.roundingToleranceClp) continue;
        const mDiff = cargo.mes - e.mes;
        if (!(mDiff === 0 || (config.allowCrossMonthFallback && mDiff === 1))) continue;

        const provKey = normalizeHeader(e.proveedor);
        if (!provKey) continue;
        const arr = byProvider.get(provKey) ?? [];
        arr.push(e);
        byProvider.set(provKey, arr);
      }

      const providerSolutions: {
        provider: string;
        egresos: CfExpense[];
        diff: number;
        sameMonthCount: number;
      }[] = [];

      for (const [, group] of byProvider.entries()) {
        if (group.length < 2) continue;
        const candidates = group.map((e) => ({
          egreso: e,
          monto: e.monto,
          dayDiff: Math.abs(cargo.mes - e.mes),
          fuzzy: 0.5,
        }));
        const subsets = findExactSubsets(
          candidates,
          cargo.monto,
          4,
          config.roundingToleranceClp,
          2,
          50_000
        );
        if (subsets.length > 0) {
          const top = subsets[0];
          const chosen = top.indices.map((i) => candidates[i].egreso);
          // Require all items in the compound payment to belong to the SAME billing month (e.g. Enel Enero Torre A + Enel Enero Piscina)
          const distinctMonths = new Set(chosen.map((e) => e.mes));
          if (distinctMonths.size > 1) continue;

          providerSolutions.push({
            provider: chosen[0].proveedor,
            egresos: chosen,
            diff: top.diff,
            sameMonthCount: chosen.filter((e) => e.mes === cargo.mes).length,
          });
        }
      }

      // Only commit when unambiguously resolved to a single provider match (zero false collisions!)
      const exactSolutions = providerSolutions.filter((s) => s.diff === 0);
      const chosenSolution =
        exactSolutions.length === 1
          ? exactSolutions[0]
          : exactSolutions.length === 0 && providerSolutions.length === 1
          ? providerSolutions[0]
          : null;

      if (chosenSolution) {
        const diffNote =
          chosenSolution.diff === 0 ? '' : ` · redondeo ${formatClp(chosenSolution.diff)}`;
        commitMatch(
          [cargo],
          chosenSolution.egresos,
          '1:N',
          chosenSolution.diff === 0 ? 90 : 84,
          `Agrupado 1:N mismo proveedor (${chosenSolution.provider}): ${chosenSolution.egresos.length} egresos de ${getMonthName(
            chosenSolution.egresos[0].mes
          )} suman ${formatClp(cargo.monto)}${diffNote}`
        );
      }
    }
  };

  if (config.enableLevel2SubsetSum) {
    // Exact-date CF passes (2A: 0d, 2B: ±2d)
    runLevel2ExactDatePass(config.level2DateToleranceDays, false);
    if (
      config.level2EnableFallbackWindow &&
      config.level2FallbackDays > config.level2DateToleranceDays
    ) {
      runLevel2ExactDatePass(config.level2FallbackDays, true);
    }

    // Month-only & multi-row Folio passes (Fix 1 for real ComunidadFeliz exports!)
    runLevel2BySameFolio();
    runLevel2MonthOnlyByGlosa();
    runLevel2SameProviderCompound();
  }

  // =========================================================================
  // NIVEL 2 INVERSO — PAREO N:1 (Varios Cargos Bancarios -> 1 Egreso CF)
  // =========================================================================
  if (config.enableLevel2ReverseNto1) {
    const remainingEgresos = egresos
      .filter((e) => !matchedEgresoIds.has(e.id))
      .sort((a, b) => b.monto - a.monto || a.fechaGiro.localeCompare(b.fechaGiro));

    for (const egreso of remainingEgresos) {
      if (matchedEgresoIds.has(egreso.id)) continue;

      if (egreso.hasExactDate) {
        const cargoCandidates = cargos
          .filter((c) => {
            if (matchedCargoIds.has(c.id)) return false;
            if (c.monto >= egreso.monto + config.roundingToleranceClp) return false;
            return daysBetween(c.fecha, egreso.fechaGiro) <= config.level2ReverseWindowDays;
          })
          .map((c) => ({
            cargo: c,
            monto: c.monto,
            dayDiff: daysBetween(c.fecha, egreso.fechaGiro),
            fuzzy: config.useFuzzyGlosa
              ? computeGlosaSimilarity(c.glosa, `${egreso.concepto} ${egreso.proveedor}`).score
              : 0,
          }))
          .filter(
            (item) => !(config.useFuzzyGlosa && isNominalBankGlosa(item.cargo.glosa) && item.fuzzy === 0)
          );

        if (cargoCandidates.length < 2) continue;

        const subsets = findExactSubsets(
          cargoCandidates,
          egreso.monto,
          Math.min(6, config.level2MaxSubsetSize),
          config.roundingToleranceClp
        );

        if (subsets.length > 0) {
          const best = subsets[0];
          const chosenCargos = best.indices
            .map((idx) => cargoCandidates[idx].cargo)
            .sort((a, b) => a.fecha.localeCompare(b.fecha));

          const dateLabel =
            best.maxDayDiff === 0
              ? `misma fecha (${formatDateCl(egreso.fechaGiro)})`
              : `ventana ±${best.maxDayDiff}d`;

          const confidence = Math.max(
            70,
            Math.min(
              95,
              90 -
                best.maxDayDiff * 4 +
                Math.round(best.avgFuzzy * 8) -
                (subsets.length > 1 ? 6 : 0) -
                Math.abs(best.diff)
            )
          );

          commitMatch(
            chosenCargos,
            [egreso],
            'N:1',
            confidence,
            `Pago fraccionado N:1 (tope TEF): ${chosenCargos.length} cargos en ${dateLabel} suman ${formatClp(
              egreso.monto
            )}`
          );
        }
      } else {
        const eligibleCargos = cargos.filter((c) => {
          if (matchedCargoIds.has(c.id)) return false;
          if (c.monto >= egreso.monto + config.roundingToleranceClp) return false;
          const mDiff = c.mes - egreso.mes;
          return mDiff === 0 || (config.allowCrossMonthFallback && mDiff === 1);
        });

        const uniqueDates = Array.from(new Set(eligibleCargos.map((c) => c.fecha))).sort();
        let bestClusterMatch: {
          cargos: BankCharge[];
          avgFuzzy: number;
          date: string;
          diff: number;
        } | null = null;

        for (const anchorDate of uniqueDates) {
          const cluster = eligibleCargos
            .filter((c) => daysBetween(c.fecha, anchorDate) <= config.level2ReverseWindowDays)
            .map((c) => ({
              cargo: c,
              monto: c.monto,
              dayDiff: daysBetween(c.fecha, anchorDate),
              fuzzy: computeGlosaSimilarity(c.glosa, `${egreso.concepto} ${egreso.proveedor}`).score,
            }));

          const relevant = cluster.filter((x) => x.fuzzy >= 0.2);
          if (relevant.length < 2) continue;

          const subsets = findExactSubsets(
            relevant,
            egreso.monto,
            4,
            config.roundingToleranceClp
          );
          if (subsets.length > 0) {
            const best = subsets[0];
            if (
              !bestClusterMatch ||
              Math.abs(best.diff) < Math.abs(bestClusterMatch.diff) ||
              (Math.abs(best.diff) === Math.abs(bestClusterMatch.diff) &&
                best.avgFuzzy > bestClusterMatch.avgFuzzy)
            ) {
              bestClusterMatch = {
                cargos: best.indices
                  .map((idx) => relevant[idx].cargo)
                  .sort((a, b) => a.fecha.localeCompare(b.fecha)),
                avgFuzzy: best.avgFuzzy,
                date: anchorDate,
                diff: best.diff,
              };
            }
          }
        }

        if (bestClusterMatch) {
          const diffNote =
            bestClusterMatch.diff === 0 ? '' : ` · redondeo ${formatClp(bestClusterMatch.diff)}`;
          commitMatch(
            bestClusterMatch.cargos,
            [egreso],
            'N:1',
            Math.min(94, Math.round(78 + bestClusterMatch.avgFuzzy * 16 - Math.abs(bestClusterMatch.diff))),
            `Pago fraccionado N:1 (tope TEF): ${bestClusterMatch.cargos.length} cargos (${formatDateCl(
              bestClusterMatch.date
            )}) suman ${formatClp(egreso.monto)}${diffNote}`
          );
        }
      }
    }
  }

  // =========================================================================
  // PASADA FINAL 1D — DESFASE > 1 MES (Cheques/facturas cobrados meses después)
  // =========================================================================
  if (config.allowAnyMonthFallback) {
    const delayedCargos = cargos
      .filter((c) => !matchedCargoIds.has(c.id))
      .sort((a, b) => a.fecha.localeCompare(b.fecha));

    for (const cargo of delayedCargos) {
      if (matchedCargoIds.has(cargo.id)) continue;
      const nominal = isNominalBankGlosa(cargo.glosa);
      const roundAmt = isRoundRepetitiveAmount(cargo.monto);

      const candidates = (egresosByMonto.get(cargo.monto) ?? [])
        .filter((e) => !matchedEgresoIds.has(e.id) && e.mes <= cargo.mes)
        .map((e) => ({
          egreso: e,
          monthDiff: cargo.mes - e.mes,
          fuzzy: computeGlosaSimilarity(cargo.glosa, `${e.concepto} ${e.proveedor}`).score,
        }))
        .filter((x) => {
          if (nominal) return x.fuzzy >= 0.25;
          // For generic bank glosas like "CHEQUE PAGADO POR CAJA", require non-round unique amount
          return !roundAmt;
        })
        .sort((a, b) => b.fuzzy - a.fuzzy || a.monthDiff - b.monthDiff);

      if (candidates.length === 1 || (candidates.length > 1 && candidates[0].fuzzy >= 0.45)) {
        const best = candidates[0];
        commitMatch(
          [cargo],
          [best.egreso],
          '1:1',
          Math.max(72, Math.min(90, Math.round(80 + best.fuzzy * 12 - best.monthDiff * 2))),
          `Exacto 1:1 desfase anual (${getMonthName(best.egreso.mes)} → ${getMonthName(
            cargo.mes
          )})`
        );
      }
    }
  }

  const summary = computeAuditSummary(cargos, egresos);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    cargos,
    egresos,
    matches,
    summary,
    executionMs: Math.max(1, Math.round(t1 - t0)),
  };
}

/**
 * Manually links 1 or N orphan bank charges to 1 or M pending ComunidadFeliz egresos
 * (supports 1:1, 1:N, N:1, and N:M manual audit reconciliation).
 */
export function applyManualMatch(
  result: ReconciliationResult,
  cargoIdsInput: string[],
  egresoIdsInput: string[],
  customNote = ''
): ReconciliationResult {
  if (cargoIdsInput.length === 0 || egresoIdsInput.length === 0) return result;

  const cargos = result.cargos.map((c) => ({ ...c, matchedEgresoIds: [...c.matchedEgresoIds] }));
  const egresos = result.egresos.map((e) => ({ ...e, matchedCargoIds: [...e.matchedCargoIds] }));
  const matches = result.matches.map((m) => ({
    ...m,
    cargoIds: [...m.cargoIds],
    egresoIds: [...m.egresoIds],
  }));

  const selectedCargos = cargos.filter(
    (c) => cargoIdsInput.includes(c.id) && c.status === 'huerfano'
  );
  const selectedEgresos = egresos.filter(
    (e) => egresoIdsInput.includes(e.id) && e.status === 'pendiente'
  );

  if (selectedCargos.length === 0 || selectedEgresos.length === 0) return result;

  const nextNum =
    matches.reduce((max, m) => {
      const n = Number(m.id.replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
    }, 0) + 1;
  const matchId = `M-${String(nextNum).padStart(4, '0')}`;

  const cargosSuma = selectedCargos.reduce((acc, c) => acc + c.monto, 0);
  const egresosSuma = selectedEgresos.reduce((acc, e) => acc + e.monto, 0);
  const diferencia = cargosSuma - egresosSuma;
  const combinedCartola = joinUniqueCartolas(selectedCargos);

  const ratioLabel = `${selectedCargos.length} cargo${
    selectedCargos.length > 1 ? 's' : ''
  } ↔ ${selectedEgresos.length} egreso${selectedEgresos.length > 1 ? 's' : ''}`;

  const reason =
    customNote.trim() ||
    (diferencia === 0
      ? `Conciliación manual exacta (${ratioLabel} = ${formatClp(cargosSuma)})`
      : `Conciliación manual con diferencia de ${formatClp(diferencia)} (${ratioLabel})`);

  const cIds = selectedCargos.map((c) => c.id);
  const eIds = selectedEgresos.map((e) => e.id);

  for (const c of selectedCargos) {
    c.status = 'conciliado';
    c.matchType = 'manual';
    c.matchId = matchId;
    c.matchedEgresoIds = eIds;
    c.confidence = 100;
    c.matchNotes = reason;
  }

  for (const e of selectedEgresos) {
    e.numeroCartola = combinedCartola;
    e.status = 'conciliado';
    e.matchType = 'manual';
    e.matchId = matchId;
    e.matchedCargoIds = cIds;
    e.confidence = 100;
    e.matchNotes = reason;
  }

  matches.push({
    id: matchId,
    type: 'manual',
    cargoIds: cIds,
    egresoIds: eIds,
    numeroCartola: combinedCartola,
    mes: selectedCargos[0].mes,
    fechaCargo: selectedCargos[0].fecha,
    cargoMonto: cargosSuma,
    egresosSuma,
    diferencia,
    confidence: 100,
    reason,
  });

  return {
    cargos,
    egresos,
    matches,
    summary: computeAuditSummary(cargos, egresos),
    executionMs: result.executionMs,
  };
}

export function unmatchByMatchId(
  result: ReconciliationResult,
  matchId: string
): ReconciliationResult {
  const cargos = result.cargos.map((c) => (c.matchId === matchId ? resetCargo(c) : c));
  const egresos = result.egresos.map((e) => (e.matchId === matchId ? resetEgreso(e) : e));
  const matches = result.matches.filter((m) => m.id !== matchId);

  return {
    cargos,
    egresos,
    matches,
    summary: computeAuditSummary(cargos, egresos),
    executionMs: result.executionMs,
  };
}

export function computeAuditSummary(
  cargos: BankCharge[],
  egresos: CfExpense[]
): AuditSummary {
  const monthlyMap = new Map<number, MonthlyAuditRow>();
  for (let m = 1; m <= 12; m++) {
    monthlyMap.set(m, {
      mes: m,
      mesNombre: getMonthName(m),
      totalCargosCount: 0,
      totalCargosAmount: 0,
      cargosConciliadosCount: 0,
      cargosConciliadosAmount: 0,
      cargos1to1Count: 0,
      cargos1toNCount: 0,
      cargosNto1Count: 0,
      cargosManualCount: 0,
      cargosHuerfanosCount: 0,
      cargosHuerfanosAmount: 0,
      cuadraturaCountPct: 0,
      cuadraturaAmountPct: 0,
      totalEgresosCount: 0,
      totalEgresosAmount: 0,
      egresosConciliadosCount: 0,
      egresosConciliadosAmount: 0,
      egresosPendientesCount: 0,
      egresosPendientesAmount: 0,
      fondoReservaConciliadoCount: 0,
      fondoReservaConciliadoAmount: 0,
      otrosFondosConciliadoCount: 0,
      otrosFondosConciliadoAmount: 0,
      gastoOperacionalConciliadoAmount: 0,
    });
  }

  let totalCargosAmount = 0;
  let cargosConciliadosCount = 0;
  let cargosConciliadosAmount = 0;
  let cargosHuerfanosCount = 0;
  let cargosHuerfanosAmount = 0;
  let earlyJanOrphansCount = 0;
  let earlyJanOrphansAmount = 0;
  let cargos1to1Count = 0;
  let cargos1to1Amount = 0;
  let cargos1toNCount = 0;
  let cargos1toNAmount = 0;
  let cargosNto1Count = 0;
  let cargosNto1Amount = 0;
  let cargosManualCount = 0;
  let cargosManualAmount = 0;

  for (const c of cargos) {
    const row = monthlyMap.get(c.mes);
    totalCargosAmount += c.monto;
    if (row) {
      row.totalCargosCount++;
      row.totalCargosAmount += c.monto;
    }

    if (c.status === 'conciliado') {
      cargosConciliadosCount++;
      cargosConciliadosAmount += c.monto;
      if (row) {
        row.cargosConciliadosCount++;
        row.cargosConciliadosAmount += c.monto;
      }
      if (c.matchType === '1:1') {
        cargos1to1Count++;
        cargos1to1Amount += c.monto;
        if (row) row.cargos1to1Count++;
      } else if (c.matchType === '1:N') {
        cargos1toNCount++;
        cargos1toNAmount += c.monto;
        if (row) row.cargos1toNCount++;
      } else if (c.matchType === 'N:1') {
        cargosNto1Count++;
        cargosNto1Amount += c.monto;
        if (row) row.cargosNto1Count++;
      } else if (c.matchType === 'manual') {
        cargosManualCount++;
        cargosManualAmount += c.monto;
        if (row) row.cargosManualCount++;
      }
    } else {
      cargosHuerfanosCount++;
      cargosHuerfanosAmount += c.monto;
      if (isEarlyJanuaryCarryoverDate(c.fecha)) {
        earlyJanOrphansCount++;
        earlyJanOrphansAmount += c.monto;
      }
      if (row) {
        row.cargosHuerfanosCount++;
        row.cargosHuerfanosAmount += c.monto;
      }
    }
  }

  let totalEgresosAmount = 0;
  let egresosConciliadosCount = 0;
  let egresosConciliadosAmount = 0;
  let egresosPendientesCount = 0;
  let egresosPendientesAmount = 0;
  let fondoReservaConciliadoCount = 0;
  let fondoReservaConciliadoAmount = 0;
  let fondoReservaPendienteCount = 0;
  let fondoReservaPendienteAmount = 0;
  let otrosFondosConciliadoCount = 0;
  let otrosFondosConciliadoAmount = 0;
  let otrosFondosPendienteCount = 0;
  let otrosFondosPendienteAmount = 0;
  let gastoOperacionalConciliadoCount = 0;
  let gastoOperacionalConciliadoAmount = 0;

  for (const e of egresos) {
    const row = monthlyMap.get(e.mes);
    totalEgresosAmount += e.monto;
    if (row) {
      row.totalEgresosCount++;
      row.totalEgresosAmount += e.monto;
    }

    if (e.status === 'conciliado' && e.numeroCartola !== null) {
      egresosConciliadosCount++;
      egresosConciliadosAmount += e.monto;
      if (row) {
        row.egresosConciliadosCount++;
        row.egresosConciliadosAmount += e.monto;
      }
      if (e.esFondoReserva) {
        fondoReservaConciliadoCount++;
        fondoReservaConciliadoAmount += e.monto;
        if (row) {
          row.fondoReservaConciliadoCount++;
          row.fondoReservaConciliadoAmount += e.monto;
        }
      } else if (e.esOtroFondo) {
        otrosFondosConciliadoCount++;
        otrosFondosConciliadoAmount += e.monto;
        if (row) {
          row.otrosFondosConciliadoCount++;
          row.otrosFondosConciliadoAmount += e.monto;
        }
      } else {
        gastoOperacionalConciliadoCount++;
        gastoOperacionalConciliadoAmount += e.monto;
        if (row) {
          row.gastoOperacionalConciliadoAmount += e.monto;
        }
      }
    } else {
      egresosPendientesCount++;
      egresosPendientesAmount += e.monto;
      if (row) {
        row.egresosPendientesCount++;
        row.egresosPendientesAmount += e.monto;
      }
      if (e.esFondoReserva) {
        fondoReservaPendienteCount++;
        fondoReservaPendienteAmount += e.monto;
      } else if (e.esOtroFondo) {
        otrosFondosPendienteCount++;
        otrosFondosPendienteAmount += e.monto;
      }
    }
  }

  const monthly: MonthlyAuditRow[] = [];
  for (let m = 1; m <= 12; m++) {
    const row = monthlyMap.get(m)!;
    row.cuadraturaCountPct =
      row.totalCargosCount > 0
        ? (row.cargosConciliadosCount / row.totalCargosCount) * 100
        : 0;
    row.cuadraturaAmountPct =
      row.totalCargosAmount > 0
        ? (row.cargosConciliadosAmount / row.totalCargosAmount) * 100
        : 0;
    monthly.push(row);
  }

  const cuadraturaCountPct =
    cargos.length > 0 ? (cargosConciliadosCount / cargos.length) * 100 : 0;
  const cuadraturaAmountPct =
    totalCargosAmount > 0 ? (cargosConciliadosAmount / totalCargosAmount) * 100 : 0;

  return {
    totalCargosCount: cargos.length,
    totalCargosAmount,
    cargosConciliadosCount,
    cargosConciliadosAmount,
    cargosHuerfanosCount,
    cargosHuerfanosAmount,
    earlyJanOrphansCount,
    earlyJanOrphansAmount,
    cargos1to1Count,
    cargos1to1Amount,
    cargos1toNCount,
    cargos1toNAmount,
    cargosNto1Count,
    cargosNto1Amount,
    cargosManualCount,
    cargosManualAmount,
    cuadraturaCountPct,
    cuadraturaAmountPct,
    totalEgresosCount: egresos.length,
    totalEgresosAmount,
    egresosConciliadosCount,
    egresosConciliadosAmount,
    egresosPendientesCount,
    egresosPendientesAmount,
    fondoReservaConciliadoCount,
    fondoReservaConciliadoAmount,
    fondoReservaPendienteCount,
    fondoReservaPendienteAmount,
    otrosFondosConciliadoCount,
    otrosFondosConciliadoAmount,
    otrosFondosPendienteCount,
    otrosFondosPendienteAmount,
    gastoOperacionalConciliadoCount,
    gastoOperacionalConciliadoAmount,
    monthly,
  };
}
