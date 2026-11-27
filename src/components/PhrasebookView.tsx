import React, { useMemo, useState } from 'react';
import { Maximize2, MessageSquarePlus, Search, Square, Volume2 } from 'lucide-react';
import {
  CLINICAL_PHRASES,
  LANGUAGES,
  PATIENT_LANGUAGE_CODES,
  PHRASE_CATEGORIES,
} from '../data/clinicalData.ts';
import type { ClinicalPhrase, PatientLanguageCode, PhraseCategory } from '../types/translator.ts';
import { speakTranslation, stopSpeaking } from '../utils/speech.ts';
import { Footer } from './Footer.tsx';
import { FullscreenDisplayModal } from './FullscreenDisplayModal.tsx';

interface PhrasebookViewProps {
  patientLang: PatientLanguageCode;
  onChangePatientLang: (lang: PatientLanguageCode) => void;
  onSendPhraseToChat: (phrase: ClinicalPhrase) => void;
  isOfflineMode: boolean;
}

export const PhrasebookView: React.FC<PhrasebookViewProps> = ({
  patientLang,
  onChangePatientLang,
  onSendPhraseToChat,
  isOfflineMode,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<PhraseCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [fullscreenPhrase, setFullscreenPhrase] = useState<ClinicalPhrase | null>(null);

  const filteredPhrases = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CLINICAL_PHRASES.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (!q) return true;
      const tr = p.translations[patientLang];
      return (
        p.es.toLowerCase().includes(q) ||
        tr.text.toLowerCase().includes(q) ||
        (tr.transliteration && tr.transliteration.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, query, patientLang]);

  const targetMeta = LANGUAGES[patientLang];

  const handlePlay = async (phrase: ClinicalPhrase) => {
    if (speakingId === phrase.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    const tr = phrase.translations[patientLang];
    setSpeakingId(phrase.id);
    await speakTranslation({
      text: tr.text,
      lang: patientLang,
      transliteration: tr.transliteration,
      isOfflineMode,
      onEnd: () => setSpeakingId((curr) => (curr === phrase.id ? null : curr)),
    });
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Guía clínica de obstetricia
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Frases médicas verificadas listas para usar con o sin conexión.
            </p>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {PATIENT_LANGUAGE_CODES.map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangePatientLang(code)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  patientLang === code
                    ? 'bg-teal-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {LANGUAGES[code].nameEs}
              </button>
            ))}
          </div>
        </div>

        {/* Search + Category Tabs */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar frase (ej: epidural, latido, marido, sangrado...)"
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas ({CLINICAL_PHRASES.length})
            </button>
            {PHRASE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === cat.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Phrases Grid */}
        {filteredPhrases.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
            No se encontraron frases que coincidan con "{query}".
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredPhrases.map((phrase) => {
              const tr = phrase.translations[patientLang];
              const isThisSpeaking = speakingId === phrase.id;
              const catLabel =
                PHRASE_CATEGORIES.find((c) => c.id === phrase.category)?.label || phrase.category;

              return (
                <article
                  key={phrase.id}
                  className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500">{catLabel}</p>
                    <p className="text-sm font-medium text-slate-700 leading-relaxed">
                      {phrase.es}
                    </p>
                    <p
                      dir={targetMeta.isRtl ? 'rtl' : 'ltr'}
                      className="font-display text-base sm:text-lg font-semibold text-slate-950 leading-snug"
                    >
                      {tr.text}
                    </p>
                    {tr.transliteration && (
                      <p className="text-xs text-teal-800 font-medium leading-relaxed">
                        {tr.transliteration}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePlay(phrase)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        isThisSpeaking
                          ? 'bg-teal-700 text-white'
                          : 'bg-teal-50 text-teal-900 hover:bg-teal-100'
                      }`}
                    >
                      {isThisSpeaking ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Detener</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-4 h-4" />
                          <span>Escuchar</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setFullscreenPhrase(phrase)}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5"
                    >
                      <Maximize2 className="w-4 h-4" />
                      <span>Grande</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSendPhraseToChat(phrase)}
                      className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1.5 ml-auto"
                    >
                      <MessageSquarePlus className="w-4 h-4" />
                      <span>Al chat</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      <Footer className="lg:hidden mt-4" />

      {fullscreenPhrase && (
        <FullscreenDisplayModal
          originalText={fullscreenPhrase.es}
          translatedText={fullscreenPhrase.translations[patientLang].text}
          transliteration={fullscreenPhrase.translations[patientLang].transliteration}
          sourceLang="es"
          targetLang={patientLang}
          isSpeaking={speakingId === fullscreenPhrase.id}
          onSpeak={() => void handlePlay(fullscreenPhrase)}
          onStopSpeak={() => {
            stopSpeaking();
            setSpeakingId(null);
          }}
          onClose={() => setFullscreenPhrase(null)}
        />
      )}
    </div>
  );
};
