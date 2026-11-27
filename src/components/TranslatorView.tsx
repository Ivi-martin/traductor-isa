import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Maximize2,
  Mic,
  Plus,
  Send,
  Square,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildOfflinePack,
  CLINICAL_PHRASES,
  LANGUAGES,
  PATIENT_LANGUAGE_CODES,
} from '../data/clinicalData.ts';
import type {
  ConversationSession,
  LanguageCode,
  OfflineLanguagePack,
  PatientLanguageCode,
  SpeakerRole,
  TranslationMessage,
} from '../types/translator.ts';
import {
  translateOfflineWithPack,
  tryInstantLocalMatch,
} from '../utils/offlineTranslator.ts';
import {
  getCachedTranslation,
  saveCachedTranslation,
} from '../utils/storage.ts';
import {
  blobToBase64,
  getSupportedAudioMimeType,
  isWebSpeechRecognitionSupported,
  speakTranslation,
  startWebSpeechRecognition,
  stopSpeaking,
} from '../utils/speech.ts';
import { Footer } from './Footer.tsx';
import { FullscreenDisplayModal } from './FullscreenDisplayModal.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface TranslatorViewProps {
  session: ConversationSession;
  patientLang: PatientLanguageCode;
  onChangePatientLang: (lang: PatientLanguageCode) => void;
  onAddMessage: (msg: TranslationMessage) => void;
  onNewSession: () => void;
  isOfflineMode: boolean;
  hasBackend: boolean;
  offlinePacks: Record<PatientLanguageCode, OfflineLanguagePack>;
  autoSpeak: boolean;
  onGoToLanguages: () => void;
}

type DirectionMode = 'auto' | 'matrona' | 'paciente';

const STARTER_PHRASE_IDS = ['triaje-1', 'dolor-1', 'exp-2', 'acomp-1'];

export const TranslatorView: React.FC<TranslatorViewProps> = ({
  session,
  patientLang,
  onChangePatientLang,
  onAddMessage,
  onNewSession,
  isOfflineMode,
  hasBackend,
  offlinePacks,
  autoSpeak,
  onGoToLanguages,
}) => {
  const [inputText, setInputText] = useState('');
  const [directionMode, setDirectionMode] = useState<DirectionMode>('auto');
  const [isTranslating, setIsTranslating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [fullscreenMsg, setFullscreenMsg] = useState<TranslationMessage | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const stopWebSpeechRef = useRef<(() => void) | null>(null);
  const cancelledRecordingRef = useRef(false);

  const currentPack = offlinePacks[patientLang];
  const isCurrentLangDownloaded = Boolean(currentPack);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session.messages.length]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      stopWebSpeechRef.current?.();
    };
  }, []);

  const formatTime = (ts: number) =>
    new Date(ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  const handlePlayMessage = async (msg: TranslationMessage) => {
    if (speakingMessageId === msg.id) {
      stopSpeaking();
      setSpeakingMessageId(null);
      return;
    }
    setSpeakingMessageId(msg.id);
    await speakTranslation({
      text: msg.translatedText,
      lang: msg.targetLang,
      transliteration: msg.transliteration,
      isOfflineMode,
      onEnd: () => setSpeakingMessageId((curr) => (curr === msg.id ? null : curr)),
      onError: (msgErr) => setErrorMsg(msgErr),
    });
  };

  const handleCopyMessage = async (msg: TranslationMessage) => {
    try {
      await navigator.clipboard.writeText(
        msg.transliteration
          ? `${msg.translatedText}\n(${msg.transliteration})`
          : msg.translatedText
      );
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((c) => (c === msg.id ? null : c)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const getEffectiveSourceAndSpeaker = (): {
    sourceLang: LanguageCode | 'auto';
    speakerHint?: SpeakerRole;
  } => {
    if (directionMode === 'matrona') return { sourceLang: 'es', speakerHint: 'matrona' };
    if (directionMode === 'paciente') return { sourceLang: patientLang, speakerHint: 'paciente' };
    return { sourceLang: 'auto' };
  };

  const dispatchTranslatedMessage = async (msg: TranslationMessage) => {
    onAddMessage(msg);
    if (autoSpeak && msg.offlineMatchType !== 'none') {
      setSpeakingMessageId(msg.id);
      await speakTranslation({
        text: msg.translatedText,
        lang: msg.targetLang,
        transliteration: msg.transliteration,
        isOfflineMode,
        onEnd: () => setSpeakingMessageId((curr) => (curr === msg.id ? null : curr)),
      });
    }
  };

  const translateText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setErrorMsg(null);
    setIsTranslating(true);

    const { sourceLang, speakerHint } = getEffectiveSourceAndSpeaker();

    try {
      // 1. Instant local lookup in downloaded dictionary or local cache (0 ms)
      const instantDictMatch = tryInstantLocalMatch({
        text,
        sourceLang,
        preferredPatientLang: patientLang,
        speakerHint,
        pack: currentPack,
      });

      if (instantDictMatch) {
        const msg: TranslationMessage = {
          id: crypto.randomUUID(),
          role: instantDictMatch.speakerRole,
          originalText: instantDictMatch.originalText,
          translatedText: instantDictMatch.translatedText,
          transliteration: instantDictMatch.transliteration,
          sourceLang: instantDictMatch.detectedLanguage,
          targetLang: instantDictMatch.targetLanguage,
          detectedAuto: sourceLang === 'auto',
          isOffline: isOfflineMode,
          offlineMatchType: 'exact',
          clinicalNote: instantDictMatch.clinicalNote,
          timestamp: Date.now(),
        };
        await dispatchTranslatedMessage(msg);
        setInputText('');
        return;
      }

      const cached = await getCachedTranslation(patientLang, sourceLang, text);
      if (cached) {
        const msg: TranslationMessage = {
          id: crypto.randomUUID(),
          role: cached.speakerRole,
          originalText: cached.originalText,
          translatedText: cached.translatedText,
          transliteration: cached.transliteration,
          sourceLang: cached.detectedLanguage,
          targetLang: cached.targetLanguage,
          detectedAuto: sourceLang === 'auto',
          isOffline: isOfflineMode,
          clinicalNote: cached.clinicalNote || 'Traducción instantánea desde caché local.',
          timestamp: Date.now(),
        };
        await dispatchTranslatedMessage(msg);
        setInputText('');
        return;
      }

      if (isOfflineMode) {
        const effectivePack = currentPack || (!hasBackend ? buildOfflinePack(patientLang) : null);
        if (!effectivePack) {
          setErrorMsg(
            `Estás sin conexión y el paquete de ${LANGUAGES[patientLang].nameEs} aún no está descargado.`
          );
          setIsTranslating(false);
          return;
        }

        const offlineResult = translateOfflineWithPack({
          text,
          sourceLang,
          preferredPatientLang: patientLang,
          speakerHint,
          pack: effectivePack,
        });

        const msg: TranslationMessage = {
          id: crypto.randomUUID(),
          role: offlineResult.speakerRole,
          originalText: offlineResult.originalText,
          translatedText: offlineResult.translatedText,
          transliteration: offlineResult.transliteration,
          sourceLang: offlineResult.detectedLanguage,
          targetLang: offlineResult.targetLanguage,
          detectedAuto: sourceLang === 'auto',
          isOffline: true,
          offlineMatchType: offlineResult.matchType,
          clinicalNote: offlineResult.clinicalNote,
          suggestions: offlineResult.suggestions,
          timestamp: Date.now(),
        };
        await dispatchTranslatedMessage(msg);
        setInputText('');
        return;
      }

      const contextMessages = session.messages.slice(-4).map((m) => ({
        role: m.role,
        text: m.originalText,
      }));

      const res = await fetch('./api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          sourceLang,
          preferredPatientLang: patientLang,
          speakerHint,
          contextMessages,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        detectedLanguage: LanguageCode;
        targetLanguage: LanguageCode;
        speakerRole: SpeakerRole;
        originalText: string;
        translatedText: string;
        transliteration?: string;
        clinicalNote?: string;
      };

      if (!res.ok) {
        throw new Error(data.error || 'No se pudo completar la traducción.');
      }

      await saveCachedTranslation(patientLang, sourceLang, {
        detectedLanguage: data.detectedLanguage,
        targetLanguage: data.targetLanguage,
        speakerRole: data.speakerRole,
        originalText: data.originalText,
        translatedText: data.translatedText,
        transliteration: data.transliteration,
        clinicalNote: data.clinicalNote,
      });

      const msg: TranslationMessage = {
        id: crypto.randomUUID(),
        role: data.speakerRole,
        originalText: data.originalText,
        translatedText: data.translatedText,
        transliteration: data.transliteration,
        sourceLang: data.detectedLanguage,
        targetLang: data.targetLanguage,
        detectedAuto: sourceLang === 'auto',
        isOffline: false,
        clinicalNote: data.clinicalNote,
        timestamp: Date.now(),
      };
      await dispatchTranslatedMessage(msg);
      setInputText('');
    } catch (err) {
      // If network unexpectedly dropped mid-request and offline pack is available, use offline fallback
      if (currentPack && err instanceof TypeError) {
        const offlineResult = translateOfflineWithPack({
          text,
          sourceLang,
          preferredPatientLang: patientLang,
          speakerHint,
          pack: currentPack,
        });
        const msg: TranslationMessage = {
          id: crypto.randomUUID(),
          role: offlineResult.speakerRole,
          originalText: offlineResult.originalText,
          translatedText: offlineResult.translatedText,
          transliteration: offlineResult.transliteration,
          sourceLang: offlineResult.detectedLanguage,
          targetLang: offlineResult.targetLanguage,
          detectedAuto: sourceLang === 'auto',
          isOffline: true,
          offlineMatchType: offlineResult.matchType,
          clinicalNote: offlineResult.clinicalNote,
          suggestions: offlineResult.suggestions,
          timestamp: Date.now(),
        };
        await dispatchTranslatedMessage(msg);
        setInputText('');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Error al traducir.');
      }
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (isTranslating || !inputText.trim()) return;
    void translateText(inputText);
  };

  const handleUseVerifiedPhrase = async (esText: string) => {
    const found = CLINICAL_PHRASES.find((p) => p.es === esText);
    if (found) {
      const tr = found.translations[patientLang];
      const msg: TranslationMessage = {
        id: crypto.randomUUID(),
        role: 'matrona',
        originalText: found.es,
        translatedText: tr.text,
        transliteration: tr.transliteration,
        sourceLang: 'es',
        targetLang: patientLang,
        detectedAuto: false,
        isOffline: isOfflineMode,
        offlineMatchType: isOfflineMode ? 'exact' : undefined,
        timestamp: Date.now(),
      };
      await dispatchTranslatedMessage(msg);
      return;
    }
    await translateText(esText);
  };

  const cleanupRecordingTimers = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordingSeconds(0);
  };

  const startVoiceCapture = async () => {
    setErrorMsg(null);
    stopSpeaking();
    setSpeakingMessageId(null);

    if (isOfflineMode) {
      if (!currentPack && hasBackend) {
        setErrorMsg(
          `Sin conexión: descarga primero el paquete de ${LANGUAGES[patientLang].nameEs} en la pestaña Idiomas.`
        );
        return;
      }
      if (!isWebSpeechRecognitionSupported()) {
        setErrorMsg(
          'Tu navegador no admite dictado por voz sin conexión. Puedes escribir o elegir frases rápidas.'
        );
        return;
      }
      const recognitionLang: LanguageCode =
        directionMode === 'paciente' ? patientLang : 'es';
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
      stopWebSpeechRef.current = startWebSpeechRecognition(
        recognitionLang,
        (transcript) => {
          void translateText(transcript);
        },
        (msg) => setErrorMsg(msg),
        () => {
          setIsRecording(false);
          cleanupRecordingTimers();
        }
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Este dispositivo no permite grabación de audio en el navegador.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelledRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        cleanupRecordingTimers();
        setIsRecording(false);

        if (cancelledRecordingRef.current) {
          return;
        }

        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: recordedType });
        if (blob.size < 400) {
          setErrorMsg('La grabación fue demasiado corta. Inténtalo de nuevo.');
          return;
        }

        setIsTranslating(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const { sourceLang, speakerHint } = getEffectiveSourceAndSpeaker();
          const contextMessages = session.messages.slice(-4).map((m) => ({
            role: m.role,
            text: m.originalText,
          }));

          const res = await fetch('./api/voice-translate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: recordedType.split(';')[0],
              sourceLang,
              preferredPatientLang: patientLang,
              speakerHint,
              contextMessages,
            }),
          });

          const data = (await res.json()) as {
            error?: string;
            detectedLanguage: LanguageCode;
            targetLanguage: LanguageCode;
            speakerRole: SpeakerRole;
            originalText: string;
            translatedText: string;
            transliteration?: string;
            clinicalNote?: string;
          };

          if (!res.ok) {
            throw new Error(data.error || 'No se pudo transcribir y traducir el audio.');
          }

          const msg: TranslationMessage = {
            id: crypto.randomUUID(),
            role: data.speakerRole,
            originalText: data.originalText,
            translatedText: data.translatedText,
            transliteration: data.transliteration,
            sourceLang: data.detectedLanguage,
            targetLang: data.targetLanguage,
            detectedAuto: sourceLang === 'auto',
            isOffline: false,
            clinicalNote: data.clinicalNote,
            timestamp: Date.now(),
          };
          await dispatchTranslatedMessage(msg);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Error al traducir la voz.');
        } finally {
          setIsTranslating(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    } catch {
      setErrorMsg('Permiso de micrófono necesario. Actívalo en los ajustes del navegador.');
      setIsRecording(false);
      cleanupRecordingTimers();
    }
  };

  const stopVoiceCapture = (cancel = false) => {
    cancelledRecordingRef.current = cancel;
    if (stopWebSpeechRef.current) {
      stopWebSpeechRef.current();
      stopWebSpeechRef.current = null;
      setIsRecording(false);
      cleanupRecordingTimers();
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setIsRecording(false);
      cleanupRecordingTimers();
    }
  };

  const starterPhrases = CLINICAL_PHRASES.filter((p) => STARTER_PHRASE_IDS.includes(p.id));
  const quickSidePhrases = CLINICAL_PHRASES.slice(0, 8);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[1fr_340px] lg:gap-6 lg:max-w-7xl lg:w-full lg:mx-auto lg:px-6 lg:py-4">
      {/* Main Translation Workspace */}
      <div className="flex-1 min-h-0 flex flex-col bg-white lg:rounded-2xl lg:border lg:border-slate-200 overflow-hidden">
        {/* Compact Patient Language Bar */}
        <div className="shrink-0 px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {PATIENT_LANGUAGE_CODES.map((code) => {
              const meta = LANGUAGES[code];
              const isSelected = patientLang === code;
              const isPackReady = Boolean(offlinePacks[code]);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangePatientLang(code)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-teal-700 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{meta.nameEs}</span>
                  {isPackReady && (
                    <span
                      title="Disponible sin conexión"
                      className={`text-[10px] ${isSelected ? 'text-teal-200' : 'text-teal-700'}`}
                    >
                      · Offline
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={onNewSession}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva consulta</span>
            </button>
          </div>
        </div>

        {/* Offline status notice when pack is missing */}
        {isOfflineMode && hasBackend && !isCurrentLangDownloaded && (
          <div className="shrink-0 px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                Sin conexión: el idioma <strong>{LANGUAGES[patientLang].nameEs}</strong> aún no está descargado.
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToLanguages}
              className="font-semibold underline whitespace-nowrap shrink-0 text-amber-900"
            >
              Ver idiomas
            </button>
          </div>
        )}

        {/* Scrollable Conversation Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[#F7F8FA]">
          {session.messages.length === 0 ? (
            <div className="max-w-xl mx-auto py-4 space-y-5">
              <div className="space-y-1.5 text-center sm:text-left">
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 text-balance">
                  Comunicación directa con {LANGUAGES[patientLang].nameEs}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Habla o escribe en español, inglés, francés o marroquí (darija). La aplicación detecta el idioma al instante, lo traduce por escrito y puede leerlo en voz alta.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-500">
                  Frases rápidas para empezar
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starterPhrases.map((phrase) => (
                    <button
                      key={phrase.id}
                      type="button"
                      onClick={() => void handleUseVerifiedPhrase(phrase.es)}
                      className="min-h-[56px] p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-teal-400 hover:bg-teal-50/30 text-left transition-colors"
                    >
                      <p className="text-sm font-medium text-slate-900 leading-snug">
                        {phrase.es}
                      </p>
                      <p
                        dir={LANGUAGES[patientLang].isRtl ? 'rtl' : 'ltr'}
                        className="mt-1 text-xs text-slate-500 line-clamp-1"
                      >
                        {phrase.translations[patientLang].text}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 max-w-3xl mx-auto">
              {session.messages.map((msg) => {
                const isMatrona = msg.role === 'matrona';
                const targetMeta = LANGUAGES[msg.targetLang];
                const sourceMeta = LANGUAGES[msg.sourceLang];
                const isThisSpeaking = speakingMessageId === msg.id;
                const isThisCopied = copiedId === msg.id;

                return (
                  <article
                    key={msg.id}
                    className={`flex flex-col ${isMatrona ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`w-full max-w-[92%] sm:max-w-[84%] rounded-2xl p-4 border ${
                        isMatrona
                          ? 'bg-teal-50/75 border-teal-200/90'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      {/* Clean unboxed metadata row */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mb-2">
                        <span
                          className={`font-semibold ${
                            isMatrona ? 'text-teal-800' : 'text-indigo-800'
                          }`}
                        >
                          {isMatrona ? 'Matrona' : 'Paciente / Acompañante'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {msg.detectedAuto ? `Detectado: ${sourceMeta.nameEs}` : sourceMeta.nameEs} →{' '}
                          {targetMeta.nameEs}
                        </span>
                        {msg.isOffline && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-medium">Sin conexión</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <time className="font-mono tabular-nums">{formatTime(msg.timestamp)}</time>
                      </div>

                      {/* Original text */}
                      <p
                        dir={sourceMeta.isRtl ? 'rtl' : 'ltr'}
                        className="text-sm text-slate-600 leading-relaxed mb-2"
                      >
                        {msg.originalText}
                      </p>

                      {/* Primary translated text */}
                      <p
                        dir={targetMeta.isRtl ? 'rtl' : 'ltr'}
                        className="font-display text-lg sm:text-xl font-semibold text-slate-950 leading-snug break-words"
                      >
                        {msg.translatedText}
                      </p>

                      {/* Latin transliteration for Darija / Arabic */}
                      {msg.transliteration && (
                        <p className="mt-1.5 text-sm text-teal-800 font-medium leading-relaxed">
                          Pronunciación: {msg.transliteration}
                        </p>
                      )}

                      {/* Optional brief clinical/offline note */}
                      {msg.clinicalNote && (
                        <p className="mt-2 text-xs text-slate-500 leading-relaxed">
                          {msg.clinicalNote}
                        </p>
                      )}

                      {/* Offline suggested verified clinical phrases */}
                      {msg.suggestions && msg.suggestions.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200/80 space-y-1.5">
                          <p className="text-xs font-medium text-slate-500">
                            Frases clínicas verificadas relacionadas:
                          </p>
                          <div className="flex flex-col gap-1.5">
                            {msg.suggestions.map((sug, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => void handleUseVerifiedPhrase(sug.es)}
                                className="min-h-[40px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-teal-400 text-left text-xs text-slate-800 transition-colors"
                              >
                                <span className="font-medium">{sug.es}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Action Buttons (>= 44px touch targets) */}
                      <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePlayMessage(msg)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                            isThisSpeaking
                              ? 'bg-teal-700 text-white'
                              : 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {isThisSpeaking ? (
                            <>
                              <Square className="w-3.5 h-3.5 fill-current" />
                              <span>Detener voz</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-4 h-4 text-teal-700" />
                              <span>Escuchar</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setFullscreenMsg(msg)}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
                        >
                          <Maximize2 className="w-4 h-4" />
                          <span>Mostrar grande</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
                        >
                          {isThisCopied ? (
                            <>
                              <Check className="w-4 h-4 text-teal-700" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
          <Footer className="lg:hidden rounded-2xl mt-4 overflow-hidden" />
        </div>

        {/* Error Toast Banner */}
        {errorMsg && (
          <div className="shrink-0 px-4 py-2.5 bg-red-50 border-t border-red-200 flex items-center justify-between gap-2 text-xs text-red-900">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-red-100"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Thumb-Zone Input & Voice Dock */}
        <div className="shrink-0 bg-white border-t border-slate-200 px-3 sm:px-4 py-3 space-y-2.5">
          {/* Direction / Auto-Detect Segmented Control */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setDirectionMode('auto')}
                className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  directionMode === 'auto'
                    ? 'bg-white text-teal-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Auto-detectar
              </button>
              <button
                type="button"
                onClick={() => setDirectionMode('matrona')}
                className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  directionMode === 'matrona'
                    ? 'bg-white text-teal-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Matrona (ES)
              </button>
              <button
                type="button"
                onClick={() => setDirectionMode('paciente')}
                className={`flex-1 sm:flex-initial min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  directionMode === 'paciente'
                    ? 'bg-white text-indigo-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Paciente ({LANGUAGES[patientLang].shortLabel})
              </button>
            </div>

            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {directionMode === 'auto'
                ? `Detecta español ↔ ${LANGUAGES[patientLang].nameEs}`
                : directionMode === 'matrona'
                  ? `Español → ${LANGUAGES[patientLang].nameEs}`
                  : `${LANGUAGES[patientLang].nameEs} → Español`}
            </span>
          </div>

          {/* Text Input + Voice Button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <form onSubmit={handleSubmitForm} className="flex-1 flex items-center gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isRecording || isTranslating}
                placeholder={
                  directionMode === 'auto'
                    ? `Escribe en español o ${LANGUAGES[patientLang].nameEs.toLowerCase()}...`
                    : directionMode === 'matrona'
                      ? 'Escribe en español para la paciente...'
                      : `La paciente escribe en ${LANGUAGES[patientLang].nameEs.toLowerCase()}...`
                }
                className="flex-1 min-h-[46px] px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 focus:bg-white transition-colors"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isTranslating || isRecording}
                aria-label="Traducir texto"
                className="min-h-[46px] min-w-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white flex items-center justify-center gap-1.5 text-sm font-medium transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
                <span className="hidden md:inline">Traducir</span>
              </button>
            </form>

            {/* Primary Voice Trigger */}
            {isRecording ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => stopVoiceCapture(false)}
                  className="flex-1 sm:flex-initial min-h-[48px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current shrink-0" />
                  <span className="whitespace-nowrap">
                    Detener y traducir ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatDuration(recordingSeconds)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => stopVoiceCapture(true)}
                  aria-label="Cancelar grabación"
                  className="min-h-[48px] min-w-[48px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isTranslating}
                onClick={() => void startVoiceCapture()}
                className="min-h-[48px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <Mic className="w-5 h-5 shrink-0" />
                <span>
                  {isTranslating
                    ? 'Traduciendo...'
                    : directionMode === 'auto'
                      ? 'Hablar (Auto)'
                      : directionMode === 'matrona'
                        ? 'Hablar (Matrona)'
                        : `Hablar (${LANGUAGES[patientLang].shortLabel})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Desktop Quick Clinical Phrases Side Panel */}
      <aside className="hidden lg:flex flex-col bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Frases rápidas de paritorio
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Toca para enviar y traducir al instante en {LANGUAGES[patientLang].nameEs}.
          </p>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {quickSidePhrases.map((phrase) => (
            <button
              key={phrase.id}
              type="button"
              onClick={() => void handleUseVerifiedPhrase(phrase.es)}
              className="w-full px-4 py-3 text-left hover:bg-teal-50/40 transition-colors"
            >
              <p className="text-sm font-medium text-slate-900 leading-snug">{phrase.es}</p>
              <p
                dir={LANGUAGES[patientLang].isRtl ? 'rtl' : 'ltr'}
                className="mt-1 text-xs text-slate-500 line-clamp-2"
              >
                {phrase.translations[patientLang].text}
              </p>
            </button>
          ))}
        </div>
      </aside>

      {/* Fullscreen Patient Display Modal */}
      {fullscreenMsg && (
        <FullscreenDisplayModal
          originalText={fullscreenMsg.originalText}
          translatedText={fullscreenMsg.translatedText}
          transliteration={fullscreenMsg.transliteration}
          sourceLang={fullscreenMsg.sourceLang}
          targetLang={fullscreenMsg.targetLang}
          isSpeaking={speakingMessageId === fullscreenMsg.id}
          onSpeak={() => void handlePlayMessage(fullscreenMsg)}
          onStopSpeak={() => {
            stopSpeaking();
            setSpeakingMessageId(null);
          }}
          onClose={() => setFullscreenMsg(null)}
        />
      )}
    </div>
  );
};
