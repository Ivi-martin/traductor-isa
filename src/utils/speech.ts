import { LANGUAGES } from '../data/clinicalData.ts';
import type { LanguageCode } from '../types/translator.ts';
import { getCachedTtsAudio, saveCachedTtsAudio } from './storage.ts';

export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startWebSpeechRecognition(
  lang: LanguageCode,
  onResult: (transcript: string) => void,
  onError: (message: string) => void,
  onEnd: () => void
): () => void {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    onError('El reconocimiento de voz sin conexión no está disponible en este navegador.');
    onEnd();
    return () => {};
  }

  const recognition = new Ctor();
  recognition.lang = LANGUAGES[lang]?.speechLocale || 'es-ES';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) {
      onResult(transcript);
    } else {
      onError('No se detectó voz clara.');
    }
  };

  recognition.onerror = (event) => {
    onError(
      event?.error === 'not-allowed'
        ? 'Permiso de micrófono denegado.'
        : 'No se pudo transcribir sin conexión. Prueba escribiendo o seleccionando el idioma.'
    );
  };

  recognition.onend = () => {
    onEnd();
  };

  recognition.start();
  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

let activeAudioElement: HTMLAudioElement | null = null;

export function stopSpeaking() {
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakWithBrowserSynthesis(
  text: string,
  lang: LanguageCode,
  onDone?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return false;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const locale = LANGUAGES[lang]?.ttsLocale || 'es-ES';
  utterance.lang = locale;
  utterance.rate = 0.94;

  const voices = window.speechSynthesis.getVoices();
  const baseLang = locale.split('-')[0];
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  utterance.onend = () => onDone?.();
  utterance.onerror = () => onDone?.();
  window.speechSynthesis.speak(utterance);
  return true;
}

export async function speakTranslation(params: {
  text: string;
  lang: LanguageCode;
  transliteration?: string;
  isOfflineMode: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (msg: string) => void;
}): Promise<void> {
  const { text, lang, transliteration, isOfflineMode, onStart, onEnd, onError } = params;
  stopSpeaking();
  onStart?.();

  const cacheKey = `${lang}:${text}`;
  const cached = await getCachedTtsAudio(cacheKey);

  const playBase64 = (base64: string, mimeType: string) => {
    const audio = new Audio(`data:${mimeType};base64,${base64}`);
    activeAudioElement = audio;
    audio.onended = () => {
      activeAudioElement = null;
      onEnd?.();
    };
    audio.onerror = () => {
      activeAudioElement = null;
      speakWithBrowserSynthesis(
        lang === 'ary' && transliteration ? text : text,
        lang,
        onEnd
      );
    };
    audio.play().catch(() => {
      activeAudioElement = null;
      speakWithBrowserSynthesis(text, lang, onEnd);
    });
  };

  if (cached) {
    playBase64(cached.audioBase64, cached.mimeType);
    return;
  }

  if (isOfflineMode) {
    const started = speakWithBrowserSynthesis(text, lang, onEnd);
    if (!started) {
      onError?.('Tu navegador no admite síntesis de voz sin conexión.');
      onEnd?.();
    }
    return;
  }

  try {
    const res = await fetch('./api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, lang, transliteration }),
    });

    if (!res.ok) {
      // Fallback gracefully to browser speech synthesis while notifying only if both fail
      const started = speakWithBrowserSynthesis(text, lang, onEnd);
      if (!started) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        onError?.(errData.error || 'No se pudo reproducir el audio.');
        onEnd?.();
      }
      return;
    }

    const data = (await res.json()) as { audioBase64: string; mimeType: string };
    if (data.audioBase64) {
      await saveCachedTtsAudio(cacheKey, data.audioBase64, data.mimeType || 'audio/wav');
      playBase64(data.audioBase64, data.mimeType || 'audio/wav');
    } else {
      speakWithBrowserSynthesis(text, lang, onEnd);
    }
  } catch {
    const started = speakWithBrowserSynthesis(text, lang, onEnd);
    if (!started) {
      onError?.('Error de conexión al reproducir voz.');
      onEnd?.();
    }
  }
}
