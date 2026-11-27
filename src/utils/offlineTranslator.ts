import type {
  LanguageCode,
  OfflineLanguagePack,
  PatientLanguageCode,
  SpeakerRole,
} from '../types/translator.ts';

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¿?¡!.,;:()"""'']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(input: string): string[] {
  const norm = normalizeText(input);
  return norm ? norm.split(' ') : [];
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function detectLanguageLocally(
  text: string,
  preferredPatientLang: PatientLanguageCode
): LanguageCode {
  const trimmed = text.trim();
  // 1. Arabic Unicode block -> Darija or Standard Arabic depending on selected pack or Darija markers
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    const darijaMarkers = ['واش', 'بزاف', 'شحال', 'دابا', 'عافاك', 'بيبي', 'الوجع', 'ديال', 'بغيت'];
    if (darijaMarkers.some((m) => trimmed.includes(m))) {
      return 'ary';
    }
    return preferredPatientLang === 'ar' ? 'ar' : 'ary';
  }

  const norm = ` ${normalizeText(trimmed)} `;
  // Spanish markers
  if (/[ñ¿¡áéíóúü]/i.test(trimmed)) return 'es';
  const esWords = [
    ' hola ',
    ' dolor ',
    ' bebe ',
    ' contracciones ',
    ' donde ',
    ' cuando ',
    ' tienes ',
    ' quiero ',
    ' necesito ',
    ' marido ',
    ' agua ',
    ' respira ',
    ' empuja ',
    ' semanas ',
    ' embarazada ',
    ' ahora ',
    ' gracias ',
    ' por favor ',
  ];
  const frWords = [
    ' bonjour ',
    ' merci ',
    ' douleur ',
    ' bebe ',
    ' ou ',
    ' avez ',
    ' vous ',
    ' je ',
    ' suis ',
    ' mari ',
    ' eau ',
    ' poussez ',
    ' respirez ',
    ' maintenant ',
    ' combien ',
    ' semaines ',
    ' enceinte ',
    ' peridurale ',
    " s'il ",
  ];
  const enWords = [
    ' hello ',
    ' pain ',
    ' baby ',
    ' contractions ',
    ' where ',
    ' when ',
    ' have ',
    ' want ',
    ' need ',
    ' husband ',
    ' water ',
    ' breathe ',
    ' push ',
    ' weeks ',
    ' pregnant ',
    ' please ',
    ' thank ',
    ' epidural ',
    ' my ',
    ' the ',
  ];
  const darijaLatinWords = [
    ' salam ',
    ' wash ',
    ' bghit ',
    ' afak ',
    ' shwiya ',
    ' bezzaf ',
    ' daba ',
    ' wjaa ',
    ' hriq ',
    ' rajel ',
    ' dyal ',
    ' mezyan ',
    ' shukran ',
    ' khassni ',
  ];

  const countHits = (words: string[]) =>
    words.reduce((acc, w) => (norm.includes(w) ? acc + 1 : acc), 0);

  const scores: Array<{ lang: LanguageCode; score: number }> = [
    { lang: 'es', score: countHits(esWords) },
    { lang: 'fr', score: countHits(frWords) + (/[àâçèêëîïôùûüœ]/i.test(trimmed) ? 2 : 0) },
    { lang: 'en', score: countHits(enWords) },
    { lang: 'ary', score: countHits(darijaLatinWords) },
  ];

  scores.sort((a, b) => b.score - a.score);
  if (scores[0].score > 0) {
    return scores[0].lang;
  }

  // Fallback: assume matrona is writing in Spanish unless explicit
  return 'es';
}

export interface OfflineTranslationResult {
  detectedLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  speakerRole: SpeakerRole;
  originalText: string;
  translatedText: string;
  transliteration?: string;
  clinicalNote?: string;
  matchType: 'exact' | 'fuzzy' | 'glossary' | 'none';
  suggestions: Array<{ es: string; target: string; transliteration?: string }>;
}

export function tryInstantLocalMatch(params: {
  text: string;
  sourceLang: LanguageCode | 'auto';
  preferredPatientLang: PatientLanguageCode;
  speakerHint?: SpeakerRole;
  pack?: OfflineLanguagePack;
}): OfflineTranslationResult | null {
  const { text, sourceLang, preferredPatientLang, speakerHint, pack } = params;
  if (!pack) return null;

  const detectedLanguage: LanguageCode =
    sourceLang === 'auto' ? detectLanguageLocally(text, preferredPatientLang) : sourceLang;
  const isSpanishInput = detectedLanguage === 'es';
  const targetLanguage: LanguageCode = isSpanishInput ? preferredPatientLang : 'es';
  const speakerRole: SpeakerRole =
    speakerHint || (isSpanishInput ? 'matrona' : 'paciente');

  const normInput = normalizeText(text);
  const inputTokens = tokenize(text);
  if (!normInput) return null;

  for (const p of pack.phrases) {
    const candidateText = isSpanishInput ? p.es : `${p.target} ${p.transliteration || ''}`;
    const normCand = normalizeText(candidateText);
    if (normCand === normInput || jaccardSimilarity(inputTokens, tokenize(candidateText)) >= 0.9) {
      return {
        detectedLanguage,
        targetLanguage,
        speakerRole,
        originalText: text,
        translatedText: isSpanishInput ? p.target : p.es,
        transliteration: isSpanishInput ? p.transliteration : undefined,
        clinicalNote: 'Traducción instantánea desde diccionario local.',
        matchType: 'exact',
        suggestions: [],
      };
    }
  }

  // Also check 1-2 word clinical glossary exact match for instant speed
  if (inputTokens.length <= 2) {
    for (const entry of pack.glossary) {
      const esNorm = normalizeText(entry.es);
      const tgtNorm = normalizeText(entry.target);
      const trNorm = entry.transliteration ? normalizeText(entry.transliteration) : '';
      if (isSpanishInput && esNorm === normInput) {
        return {
          detectedLanguage,
          targetLanguage,
          speakerRole,
          originalText: text,
          translatedText: entry.target,
          transliteration: entry.transliteration,
          clinicalNote: 'Término clínico del diccionario local.',
          matchType: 'exact',
          suggestions: [],
        };
      }
      if (!isSpanishInput && (tgtNorm === normInput || (trNorm && trNorm === normInput))) {
        return {
          detectedLanguage,
          targetLanguage,
          speakerRole,
          originalText: text,
          translatedText: entry.es,
          clinicalNote: 'Término clínico del diccionario local.',
          matchType: 'exact',
          suggestions: [],
        };
      }
    }
  }

  return null;
}

export function translateOfflineWithPack(params: {
  text: string;
  sourceLang: LanguageCode | 'auto';
  preferredPatientLang: PatientLanguageCode;
  speakerHint?: SpeakerRole;
  pack: OfflineLanguagePack;
}): OfflineTranslationResult {
  const { text, sourceLang, preferredPatientLang, speakerHint, pack } = params;

  const detectedLanguage: LanguageCode =
    sourceLang === 'auto' ? detectLanguageLocally(text, preferredPatientLang) : sourceLang;

  const isSpanishInput = detectedLanguage === 'es';
  const targetLanguage: LanguageCode = isSpanishInput ? preferredPatientLang : 'es';
  const speakerRole: SpeakerRole =
    speakerHint || (isSpanishInput ? 'matrona' : 'paciente');

  const normInput = normalizeText(text);
  const inputTokens = tokenize(text);

  // 1. Exact or near-exact match in verified clinical phrases
  let bestPhrase: (typeof pack.phrases)[number] | null = null;
  let bestScore = 0;

  const scoredPhrases = pack.phrases.map((p) => {
    const candidateText = isSpanishInput
      ? p.es
      : `${p.target} ${p.transliteration || ''}`;
    const normCand = normalizeText(candidateText);
    if (normCand === normInput) {
      return { phrase: p, score: 1 };
    }
    const candTokens = tokenize(candidateText);
    const score = jaccardSimilarity(inputTokens, candTokens);
    return { phrase: p, score };
  });

  scoredPhrases.sort((a, b) => b.score - a.score);
  if (scoredPhrases.length > 0) {
    bestPhrase = scoredPhrases[0].phrase;
    bestScore = scoredPhrases[0].score;
  }

  const topSuggestions = scoredPhrases
    .filter((s) => s.score >= 0.15)
    .slice(0, 3)
    .map((s) => ({
      es: s.phrase.es,
      target: s.phrase.target,
      transliteration: s.phrase.transliteration,
    }));

  if (bestPhrase && bestScore >= 0.85) {
    return {
      detectedLanguage,
      targetLanguage,
      speakerRole,
      originalText: text,
      translatedText: isSpanishInput ? bestPhrase.target : bestPhrase.es,
      transliteration: isSpanishInput ? bestPhrase.transliteration : undefined,
      clinicalNote: 'Frase clínica verificada sin conexión.',
      matchType: 'exact',
      suggestions: [],
    };
  }

  if (bestPhrase && bestScore >= 0.45) {
    return {
      detectedLanguage,
      targetLanguage,
      speakerRole,
      originalText: text,
      translatedText: isSpanishInput ? bestPhrase.target : bestPhrase.es,
      transliteration: isSpanishInput ? bestPhrase.transliteration : undefined,
      clinicalNote: 'Coincidencia clínica aproximada sin conexión.',
      matchType: 'fuzzy',
      suggestions: topSuggestions,
    };
  }

  // 2. Glossary token & phrase substitution for custom short inputs offline
  const glossaryMap = new Map<string, { out: string; translit?: string }>();
  for (const entry of pack.glossary) {
    if (isSpanishInput) {
      glossaryMap.set(normalizeText(entry.es), {
        out: entry.target,
        translit: entry.transliteration,
      });
    } else {
      glossaryMap.set(normalizeText(entry.target), { out: entry.es });
      if (entry.transliteration) {
        glossaryMap.set(normalizeText(entry.transliteration), { out: entry.es });
      }
    }
  }

  const translatedParts: string[] = [];
  const translitParts: string[] = [];
  let matchedGlossaryCount = 0;

  let i = 0;
  while (i < inputTokens.length) {
    // Try 2-word bigram first
    const bigram = i + 1 < inputTokens.length ? `${inputTokens[i]} ${inputTokens[i + 1]}` : '';
    if (bigram && glossaryMap.has(bigram)) {
      const hit = glossaryMap.get(bigram)!;
      translatedParts.push(hit.out);
      if (hit.translit) translitParts.push(hit.translit);
      matchedGlossaryCount++;
      i += 2;
      continue;
    }
    const token = inputTokens[i];
    if (glossaryMap.has(token)) {
      const hit = glossaryMap.get(token)!;
      translatedParts.push(hit.out);
      if (hit.translit) translitParts.push(hit.translit);
      matchedGlossaryCount++;
    } else {
      translatedParts.push(token);
      if (isSpanishInput && (pack.lang === 'ary' || pack.lang === 'ar')) {
        translitParts.push(token);
      }
    }
    i++;
  }

  if (matchedGlossaryCount > 0) {
    return {
      detectedLanguage,
      targetLanguage,
      speakerRole,
      originalText: text,
      translatedText: translatedParts.join(' '),
      transliteration: translitParts.length > 0 ? translitParts.join(' ') : undefined,
      clinicalNote: 'Traducción por glosario sin conexión. Verifica con las frases clínicas sugeridas.',
      matchType: 'glossary',
      suggestions: topSuggestions,
    };
  }

  return {
    detectedLanguage,
    targetLanguage,
    speakerRole,
    originalText: text,
    translatedText:
      isSpanishInput
        ? `[Sin conexión: no hay coincidencia exacta para "${text}". Usa una frase clínica sugerida.]`
        : `[Sin conexión: no se pudo traducir "${text}" sin internet. Prueba con palabras clave clínicas.]`,
    clinicalNote: 'Sin conexión: frase fuera del diccionario obstétrico descargado.',
    matchType: 'none',
    suggestions: topSuggestions.length > 0
      ? topSuggestions
      : pack.phrases.slice(0, 3).map((p) => ({
          es: p.es,
          target: p.target,
          transliteration: p.transliteration,
        })),
  };
}
