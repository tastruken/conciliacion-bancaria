import { stripAccents } from '../utils/normalizers';

const STOP_WORDS = new Set([
  'tef',
  'trf',
  'traspaso',
  'trasp',
  'transferencia',
  'transf',
  'pago',
  'pagos',
  'servicio',
  'servicios',
  'serv',
  'cargo',
  'cheque',
  'chq',
  'ch',
  'pac',
  'pat',
  'nomina',
  'abono',
  'banco',
  'chile',
  'santander',
  'bci',
  'itau',
  'scotiabank',
  'estado',
  'cta',
  'cte',
  'cuenta',
  'corriente',
  'factura',
  'fact',
  'boleta',
  'bol',
  'nro',
  'num',
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'en',
  'por',
  'para',
  'con',
  'sin',
  'a',
  'al',
  'y',
  'e',
  'o',
  'sa',
  'spa',
  'ltda',
  'eirl',
  'cia',
  'limitada',
  'sociedad',
  'mes',
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]);

export function tokenizeBankingText(text: string): string[] {
  const clean = stripAccents(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!clean) return [];

  return clean
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok) && !/^\d+$/.test(tok));
}

function getBigrams(str: string): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < str.length - 1; i++) {
    const bg = str.slice(i, i + 2);
    map.set(bg, (map.get(bg) ?? 0) + 1);
  }
  return map;
}

function diceSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const mapA = getBigrams(a);
  const mapB = getBigrams(b);

  let intersection = 0;
  for (const [bg, countA] of mapA.entries()) {
    const countB = mapB.get(bg) ?? 0;
    intersection += Math.min(countA, countB);
  }

  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

export interface FuzzyMatchScore {
  score: number; // 0..1
  matchedTokens: string[];
}

/**
 * Computes fuzzy text similarity between a bank glosa (e.g. "TEF JUAN EDUARDO BELTRAN")
 * and ComunidadFeliz concepto/proveedor (e.g. "Honorarios Administración - Juan Eduardo Beltrán").
 * Combines token containment (handles truncated bank glosas) with Dice bigram similarity.
 */
export function computeGlosaSimilarity(glosa: string, conceptoAndProveedor: string): FuzzyMatchScore {
  const tokensA = tokenizeBankingText(glosa);
  const tokensB = tokenizeBankingText(conceptoAndProveedor);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return { score: 0, matchedTokens: [] };
  }

  const matchedTokens: string[] = [];
  let tokenMatchWeight = 0;

  for (const tokA of tokensA) {
    let bestTokScore = 0;
    for (const tokB of tokensB) {
      if (tokA === tokB) {
        bestTokScore = 1;
        break;
      }
      // Prefix match (common when banks truncate names: "DISTRIBUC" vs "DISTRIBUCION")
      if (
        (tokA.length >= 4 && tokB.startsWith(tokA)) ||
        (tokB.length >= 4 && tokA.startsWith(tokB))
      ) {
        bestTokScore = Math.max(bestTokScore, 0.88);
      } else if (tokA.length >= 4 && tokB.length >= 4) {
        const dice = diceSimilarity(tokA, tokB);
        if (dice >= 0.72) {
          bestTokScore = Math.max(bestTokScore, dice * 0.9);
        }
      }
    }
    if (bestTokScore >= 0.65) {
      matchedTokens.push(tokA);
      tokenMatchWeight += bestTokScore;
    }
  }

  // If ZERO meaningful tokens matched between the two strings, do not let random 2-letter bigrams produce a false positive score!
  if (matchedTokens.length === 0) {
    return { score: 0, matchedTokens: [] };
  }

  const minLen = Math.min(tokensA.length, tokensB.length);
  const maxLen = Math.max(tokensA.length, tokensB.length);

  // Containment rewards when the shorter string (often bank glosa) is fully present in the longer CF concept
  const containment = tokenMatchWeight / minLen;
  const jaccardLike = tokenMatchWeight / maxLen;
  const joinedDice = diceSimilarity(tokensA.join(' '), tokensB.join(' '));

  const score = Math.min(1, containment * 0.65 + jaccardLike * 0.2 + joinedDice * 0.15);

  return {
    score,
    matchedTokens: Array.from(new Set(matchedTokens)),
  };
}
