import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildOfflinePack,
  getOfflinePackSummaries,
  LANGUAGES,
  PATIENT_LANGUAGE_CODES,
} from './src/data/clinicalData.ts';
import type {
  LanguageCode,
  PatientLanguageCode,
  SpeakerRole,
} from './src/types/translator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withGeminiRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient || attempt === maxRetries) {
        break;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function formatServerError(err: unknown, fallback: string): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 503, message: 'Servicio de traducción no configurado en el servidor.' };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'El servicio de traducción está saturado en este momento. Inténtalo de nuevo en unos segundos o activa el modo sin conexión.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Límite temporal de peticiones alcanzado. Espera unos segundos o usa un paquete descargado sin conexión.',
    };
  }
  return { status: 500, message: raw || fallback };
}

function isValidPatientLang(code: string): code is PatientLanguageCode {
  return (PATIENT_LANGUAGE_CODES as string[]).includes(code);
}

function isValidLang(code: string): code is LanguageCode {
  return code === 'es' || isValidPatientLang(code);
}

async function translateClinicallyWithGemini(params: {
  text: string;
  sourceLang: LanguageCode | 'auto';
  preferredPatientLang: PatientLanguageCode;
  speakerHint?: SpeakerRole;
  contextMessages?: Array<{ role: SpeakerRole; text: string }>;
}) {
  const ai = getGeminiClient();
  const { text, sourceLang, preferredPatientLang, speakerHint, contextMessages } = params;

  const targetLangHint = LANGUAGES[preferredPatientLang];
  const recentContext =
    contextMessages && contextMessages.length > 0
      ? contextMessages
          .slice(-4)
          .map((m) => `${m.role === 'matrona' ? 'Matrona (ES)' : 'Paciente'}: ${m.text}`)
          .join('\n')
      : 'Ninguno';

  const systemInstruction = `Eres un intérprete médico experto en obstetricia, paritorio y matronería. Traduces de forma inmediata, cálida, respetuosa y clínicamente precisa entre una matrona hispanohablante y mujeres embarazadas/puérperas o sus maridos/acompañantes (que hablan inglés, francés, marroquí darija o árabe estándar).

Reglas estrictas:
1. Detección automática del idioma de entrada:
   - Identifica si el texto original está en español ("es"), inglés ("en"), francés ("fr"), marroquí darija ("ary") o árabe estándar ("ar").
   - Si "sourceLang" es "auto":
     * Si el idioma detectado es español ("es"), traduce al idioma preferido de la paciente ("${preferredPatientLang}", ${targetLangHint.nameEs}) y asigna speakerRole="matrona".
     * Si el idioma detectado es inglés ("en"), francés ("fr"), darija ("ary") o árabe ("ar"), traduce al español ("es") y asigna speakerRole="paciente".
   - Si "sourceLang" es un idioma específico distinto de "auto", respétalo como idioma origen: si es "es", traduce a "${preferredPatientLang}"; si es paciente ("en"/"fr"/"ary"/"ar"), traduce a "es".
2. Precisión obstétrica y tono empático:
   - Usa lenguaje claro, comprensible y calmado para la paciente o su marido/acompañante.
   - Si el idioma destino es marroquí darija ("ary"), escribe la traducción principal en Darija marroquí natural con escritura árabe (الدارجة المغربية) e incluye SIEMPRE una transcripción fonética latina clara y fácil de leer en "transliteration" (ej: "Wash kayn chi hriq?").
   - Si el idioma destino es árabe estándar ("ar"), escribe en árabe estándar claro e incluye también "transliteration" en caracteres latinos.
   - Si el idioma destino es "es", "en" o "fr", deja "transliteration" vacío ("").
3. En "clinicalNote" añade solo una breve aclaración cultural o clínica de máximo 12 palabras si es realmente útil (por ejemplo si hay ambigüedad médica o término dialectal marroquí); si no hace falta, déjalo vacío "".`;

  const prompt = `Contexto reciente de la conversación:
${recentContext}

Parámetros:
- Idioma origen solicitado: ${sourceLang}
- Idioma preferido paciente/acompañante: ${preferredPatientLang} (${targetLangHint.nameEs})
- Pista de quién habla: ${speakerHint ?? 'auto'}

Texto a traducir:
"""${text}"""`;

  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedLanguage: {
              type: Type.STRING,
              description: 'Código ISO detectado del texto origen: es, en, fr, ary, o ar',
            },
            targetLanguage: {
              type: Type.STRING,
              description: 'Código ISO del idioma destino traducido: es, en, fr, ary, o ar',
            },
            speakerRole: {
              type: Type.STRING,
              description: 'matrona o paciente',
            },
            translatedText: {
              type: Type.STRING,
              description: 'Texto traducido completo y natural',
            },
            transliteration: {
              type: Type.STRING,
              description:
                'Transcripción fonética latina cuando el destino es ary o ar; cadena vacía en caso contrario',
            },
            clinicalNote: {
              type: Type.STRING,
              description: 'Nota clínica breve opcional en español (máx 12 palabras) o cadena vacía',
            },
          },
          required: [
            'detectedLanguage',
            'targetLanguage',
            'speakerRole',
            'translatedText',
            'transliteration',
            'clinicalNote',
          ],
        },
      },
    })
  );

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    detectedLanguage?: string;
    targetLanguage?: string;
    speakerRole?: string;
    translatedText?: string;
    transliteration?: string;
    clinicalNote?: string;
  };

  const detectedLanguage: LanguageCode = isValidLang(parsed.detectedLanguage || '')
    ? (parsed.detectedLanguage as LanguageCode)
    : sourceLang !== 'auto'
      ? sourceLang
      : 'es';

  const targetLanguage: LanguageCode = isValidLang(parsed.targetLanguage || '')
    ? (parsed.targetLanguage as LanguageCode)
    : detectedLanguage === 'es'
      ? preferredPatientLang
      : 'es';

  const speakerRole: SpeakerRole =
    parsed.speakerRole === 'matrona' || parsed.speakerRole === 'paciente'
      ? parsed.speakerRole
      : detectedLanguage === 'es'
        ? 'matrona'
        : 'paciente';

  return {
    detectedLanguage,
    targetLanguage,
    speakerRole,
    originalText: text,
    translatedText: (parsed.translatedText || '').trim(),
    transliteration: (parsed.transliteration || '').trim() || undefined,
    clinicalNote: (parsed.clinicalNote || '').trim() || undefined,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/offline-packs', (_req, res) => {
    res.json({ packs: getOfflinePackSummaries() });
  });

  app.get('/api/offline-packs/:lang', (req, res) => {
    const lang = req.params.lang;
    if (!isValidPatientLang(lang)) {
      res.status(400).json({ error: 'Idioma no válido para descarga sin conexión.' });
      return;
    }
    const pack = buildOfflinePack(lang);
    res.json(pack);
  });

  app.post('/api/translate', async (req, res) => {
    try {
      const { text, sourceLang = 'auto', preferredPatientLang = 'en', speakerHint, contextMessages } =
        req.body ?? {};

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Introduce un texto para traducir.' });
        return;
      }
      if (!isValidPatientLang(preferredPatientLang)) {
        res.status(400).json({ error: 'Idioma de paciente no válido.' });
        return;
      }
      const normalizedSource: LanguageCode | 'auto' =
        sourceLang === 'auto' || isValidLang(sourceLang) ? sourceLang : 'auto';

      const result = await translateClinicallyWithGemini({
        text: text.trim(),
        sourceLang: normalizedSource,
        preferredPatientLang,
        speakerHint,
        contextMessages,
      });

      res.json(result);
    } catch (err) {
      const { status, message } = formatServerError(err, 'Error al traducir.');
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/voice-translate', async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = 'audio/webm',
        sourceLang = 'auto',
        preferredPatientLang = 'en',
        speakerHint,
        contextMessages,
      } = req.body ?? {};

      if (typeof audioBase64 !== 'string' || audioBase64.length < 20) {
        res.status(400).json({ error: 'No se recibió audio válido para transcribir.' });
        return;
      }
      if (!isValidPatientLang(preferredPatientLang)) {
        res.status(400).json({ error: 'Idioma de paciente no válido.' });
        return;
      }

      const ai = getGeminiClient();

      const langHintPrompt =
        sourceLang === 'auto'
          ? 'Spanish, English, French, Moroccan Darija, or Standard Arabic'
          : LANGUAGES[sourceLang as LanguageCode]?.nameEs || 'Spanish, English, French, or Arabic';

      const transcribeResponse = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: `Transcribe the spoken audio accurately in its original language (${langHintPrompt}). If it is Moroccan Darija, transcribe naturally in Arabic script or Darija as spoken. Output only the exact transcription without timestamps or commentary.`,
              },
            ],
          },
        })
      );

      const transcript = (transcribeResponse.text ?? '').trim();
      if (!transcript) {
        res.status(422).json({
          error: 'No se pudo distinguir voz clara en la grabación. Inténtalo hablando más cerca del micrófono.',
        });
        return;
      }

      const normalizedSource: LanguageCode | 'auto' =
        sourceLang === 'auto' || isValidLang(sourceLang) ? sourceLang : 'auto';

      const translated = await translateClinicallyWithGemini({
        text: transcript,
        sourceLang: normalizedSource,
        preferredPatientLang,
        speakerHint,
        contextMessages,
      });

      res.json(translated);
    } catch (err) {
      const { status, message } = formatServerError(err, 'Error al procesar el audio.');
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { text, lang = 'es', transliteration } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Texto vacío para síntesis de voz.' });
        return;
      }

      const ai = getGeminiClient();
      const langLabel = isValidLang(lang) ? LANGUAGES[lang].nameEs : 'español';
      const spokenPrompt =
        lang === 'ary' && typeof transliteration === 'string' && transliteration.trim()
          ? `Read aloud naturally in Moroccan Darija Arabic: ${text.trim()}`
          : text.trim();

      const response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: spokenPrompt,
                  speechMetadata: {
                    style: `Calm, warm, reassuring clinical midwife speaking clearly in ${langLabel}`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        })
      );

      const part = response.candidates?.[0]?.content?.parts?.[0];
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        res.status(502).json({ error: 'No se pudo generar el audio de voz.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType });
    } catch (err) {
      const { status, message } = formatServerError(err, 'Error generando voz.');
      res.status(status).json({ error: message });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MatronaVoz server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MatronaVoz server:', err);
  process.exit(1);
});
