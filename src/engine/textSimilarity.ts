// ============================================================================
// MOTOR DE SIMILITUD DE TEXTO, EXTRACCIÓN DE RUT, FOLIOS Y RAZONES SOCIALES
// ============================================================================

const STOPWORDS_EMPRESA = new Set([
  'spa', 'ltda', 'limitada', 'sa', 'eirl', 'cia', 'sociedad', 'soc',
  'comercial', 'com', 'inversiones', 'inv', 'servicios', 'serv',
  'ingenieria', 'ing', 'constructora', 'inmobiliaria', 'inmob',
  'empresa', 'chile', 'chilena', 'distribucion', 'distribuidora',
  'administracion', 'comunidad', 'edificio', 'condominio', 'de', 'del',
  'la', 'las', 'el', 'los', 'y', 'en', 'por', 'para', 'con', 'a',
  'traspaso', 'transferencia', 'pago', 'cargo', 'abono', 'automatico',
  'electronico', 'cuenta', 'corriente', 'tef', 'pac', 'cheque'
]);

/**
 * Normaliza nombres de empresas y personas para cruces bancarios en Chile
 */
export function normalizarTextoEmpresa(texto: string): string {
  if (!texto) return '';

  let normalizado = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, ''); // Quita tildes

  normalizado = normalizado
    .replace(/\b(s\.p\.a\.?|s\.a\.?|e\.i\.r\.l\.?|ltda\.?|cia\.?)\b/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalizado;
}

/**
 * Extrae las palabras significativas (tokens) de un nombre comercial o persona
 */
export function extraerTokensSignificativos(texto: string): string[] {
  const limpio = normalizarTextoEmpresa(texto);
  if (!limpio) return [];
  const palabras = limpio.split(' ').filter((w) => w.length >= 2 && !/^\d+$/.test(w));
  const filtradas = palabras.filter((w) => !STOPWORDS_EMPRESA.has(w));
  // Si todas las palabras eran genéricas (ej: "Servicios Integrales"), devolvemos las originales >= 3 letras
  return filtradas.length > 0 ? filtradas : palabras.filter((w) => w.length >= 3);
}

/**
 * Extrae y normaliza un RUT chileno desde cualquier texto o glosa (ej: "78.921.690-8" o "0789216908" -> "78921690-8")
 */
export function extraerRutChileno(texto?: string): string | undefined {
  if (!texto) return undefined;
  const str = String(texto).trim();

  // Formato con guión: 12.345.678-9 o 12345678-K
  const matchConGuion = str.match(/\b(\d{1,2}\.?\d{3}\.?\d{3})\s*-\s*([0-9kK])\b/);
  if (matchConGuion) {
    const cuerpo = matchConGuion[1].replace(/\./g, '').replace(/^0+/, '');
    const dv = matchConGuion[2].toLowerCase();
    if (cuerpo.length >= 6) {
      return `${cuerpo}-${dv}`;
    }
  }

  // Formato bancario de 9 o 10 dígitos pegados con 0 inicial (ej: "0789216908" o "076972124K")
  const matchPegado = str.match(/\b0?(\d{7,8})([0-9kK])\b/);
  if (matchPegado) {
    const cuerpo = matchPegado[1].replace(/^0+/, '');
    const dv = matchPegado[2].toLowerCase();
    if (cuerpo.length >= 7) {
      return `${cuerpo}-${dv}`;
    }
  }

  return undefined;
}

/**
 * Extrae números de documento / folios posibles desde el campo N° Documento y desde la glosa bancaria
 */
export function extraerPosiblesFolios(glosa: string, numeroDocumento?: string): number[] {
  const resultado = new Set<number>();

  if (numeroDocumento) {
    const limpioDoc = String(numeroDocumento).replace(/\D/g, '');
    const numDoc = parseInt(limpioDoc, 10);
    if (!isNaN(numDoc) && numDoc > 0) {
      resultado.add(numDoc);
    }
  }

  if (glosa) {
    const matches = glosa.match(/\b\d{2,10}\b/g);
    if (matches) {
      for (const m of matches) {
        const n = parseInt(m, 10);
        // Evitar años comunes aislados como 2025, 2026 si no son folios, aunque permitirlos si coinciden
        if (!isNaN(n) && n > 0) {
          resultado.add(n);
        }
      }
    }
  }

  return Array.from(resultado);
}

/**
 * Calcula la distancia Levenshtein entre dos cadenas
 */
export function calcularDistanciaLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + costo
      );
    }
  }

  return dp[m][n];
}

export function similitudLevenshtein(a: string, b: string): number {
  const s1 = normalizarTextoEmpresa(a);
  const s2 = normalizarTextoEmpresa(b);
  if (!s1 && !s2) return 1;
  if (!s1 || !s2) return 0;

  const maxLen = Math.max(s1.length, s2.length);
  if (maxLen === 0) return 1.0;

  return 1 - calcularDistanciaLevenshtein(s1, s2) / maxLen;
}

/**
 * Calcula un puntaje de similitud [0.0 a 1.0] entre dos nombres (Glosa Banco vs Proveedor ERP).
 * Soporta nombres de 1 sola palabra ("WOM S.A."), abreviaturas ("SERV. INMOB.") y textos truncados.
 */
export function puntajeSimilitudNombres(nombreA: string, nombreB: string): number {
  const tokensA = extraerTokensSignificativos(nombreA);
  const tokensB = extraerTokensSignificativos(nombreB);

  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const strA = tokensA.join(' ');
  const strB = tokensB.join(' ');

  if (strA === strB) return 1.0;
  if (strA.includes(strB) || strB.includes(strA)) return 0.92;

  // Comparación token a token (incluyendo prefijos por truncamiento o abreviaturas de >= 3 letras)
  let coincidenciasFuertes = 0;
  let coincidenciasPrefijo = 0;

  for (const ta of tokensA) {
    for (const tb of tokensB) {
      if (ta === tb) {
        coincidenciasFuertes++;
        break;
      }
      if (ta.length >= 4 && tb.length >= 4 && similitudLevenshtein(ta, tb) >= 0.8) {
        coincidenciasFuertes += 0.9;
        break;
      }
      // Abreviatura o truncamiento (ej: "alca" vs "alcalde", "inmob" vs "inmobiliaria")
      const minLen = Math.min(ta.length, tb.length);
      if (minLen >= 3 && (ta.startsWith(tb) || tb.startsWith(ta))) {
        coincidenciasPrefijo += 0.8;
        break;
      }
    }
  }

  const totalScore = coincidenciasFuertes + coincidenciasPrefijo;
  const minTokens = Math.min(tokensA.length, tokensB.length);

  if (minTokens === 1) {
    // Si uno de los nombres tiene 1 sola palabra distintiva (ej: "WOM", "ENEL", "SANTANDER")
    if (coincidenciasFuertes >= 0.9) return 0.95;
    if (coincidenciasPrefijo >= 0.8) return 0.82;
  }

  const ratio = Math.min(1.0, totalScore / minTokens);
  const levGlobal = similitudLevenshtein(strA, strB);

  return Math.max(ratio, levGlobal);
}

/**
 * Determina si dos nombres son compatibles para match directo
 */
export function sonNombresCompatibles(nombreA: string, nombreB: string): boolean {
  return puntajeSimilitudNombres(nombreA, nombreB) >= 0.65;
}

/**
 * Calcula la diferencia absoluta en días entre dos fechas YYYY-MM-DD
 */
export function diferenciaDiasFechas(fechaA?: string, fechaB?: string): number {
  if (!fechaA || !fechaB) return 999;
  const d1 = new Date(fechaA);
  const d2 = new Date(fechaB);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 999;
  return Math.round(Math.abs(d1.getTime() - d2.getTime()) / (1000 * 60 * 60 * 24));
}
