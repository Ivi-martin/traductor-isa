import React from 'react';
import { Square, Volume2, X } from 'lucide-react';
import { LANGUAGES } from '../data/clinicalData.ts';
import type { LanguageCode } from '../types/translator.ts';

interface FullscreenDisplayModalProps {
  originalText: string;
  translatedText: string;
  transliteration?: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  isSpeaking: boolean;
  onSpeak: () => void;
  onStopSpeak: () => void;
  onClose: () => void;
}

export const FullscreenDisplayModal: React.FC<FullscreenDisplayModalProps> = ({
  originalText,
  translatedText,
  transliteration,
  sourceLang,
  targetLang,
  isSpeaking,
  onSpeak,
  onStopSpeak,
  onClose,
}) => {
  const targetMeta = LANGUAGES[targetLang];
  const sourceMeta = LANGUAGES[sourceLang];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pantalla completa para lectura de la paciente"
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between p-5 sm:p-8"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="text-sm text-slate-300">
          <span>{sourceMeta.nameEs}</span>
          <span className="mx-2 text-slate-500" aria-hidden="true">
            →
          </span>
          <span className="text-teal-300 font-medium">{targetMeta.nameEs}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center gap-2 text-sm font-medium"
        >
          <X className="w-5 h-5" />
          <span>Cerrar</span>
        </button>
      </div>

      <div className="my-auto py-6 max-w-4xl mx-auto w-full space-y-6">
        <p className="text-base sm:text-lg text-slate-400 leading-relaxed">{originalText}</p>

        <p
          dir={targetMeta.isRtl ? 'rtl' : 'ltr'}
          className="font-display font-bold text-white leading-snug tracking-tight break-words"
          style={{ fontSize: 'clamp(1.75rem, 5vw, 3.25rem)' }}
        >
          {translatedText}
        </p>

        {transliteration && (
          <p className="text-lg sm:text-xl text-teal-300 font-medium leading-relaxed">
            {transliteration}
          </p>
        )}
      </div>

      <div className="pt-4 border-t border-slate-800 flex items-center justify-center">
        <button
          type="button"
          onClick={isSpeaking ? onStopSpeak : onSpeak}
          className="w-full sm:w-auto min-h-[52px] px-8 py-3 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-semibold text-base flex items-center justify-center gap-3 transition-colors"
        >
          {isSpeaking ? (
            <>
              <Square className="w-5 h-5 fill-current" />
              <span>Detener audio</span>
            </>
          ) : (
            <>
              <Volume2 className="w-5 h-5" />
              <span>Escuchar en voz alta</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
