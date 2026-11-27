import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { getOfflinePackSummaries, LANGUAGES } from '../data/clinicalData.ts';
import type {
  AppSettings,
  OfflineLanguagePack,
  PatientLanguageCode,
} from '../types/translator.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface OfflineLanguagesViewProps {
  offlinePacks: Record<PatientLanguageCode, OfflineLanguagePack>;
  settings: AppSettings;
  isNetworkOnline: boolean;
  onDownloadPack: (lang: PatientLanguageCode) => Promise<void>;
  onDeletePack: (lang: PatientLanguageCode) => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

export const OfflineLanguagesView: React.FC<OfflineLanguagesViewProps> = ({
  offlinePacks,
  settings,
  isNetworkOnline,
  onDownloadPack,
  onDeletePack,
  onUpdateSettings,
}) => {
  const [downloadingLang, setDownloadingLang] = useState<PatientLanguageCode | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const summaries = getOfflinePackSummaries();

  const formatKb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

  const handleDownload = async (lang: PatientLanguageCode) => {
    setErrorMsg(null);
    setDownloadingLang(lang);
    try {
      await onDownloadPack(lang);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo descargar el paquete. Comprueba tu conexión.'
      );
    } finally {
      setDownloadingLang(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-6">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Idiomas sin conexión y ajustes
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
            Descarga los paquetes clínicos para poder traducir y escuchar frases obstétricas en paritorios o zonas sin cobertura móvil.
          </p>
        </div>

        {/* Preferences Card */}
        <section className="rounded-2xl bg-white border border-slate-200 divide-y divide-slate-100">
          <div className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                {settings.forcedOfflineMode || !isNetworkOnline ? (
                  <WifiOff className="w-4 h-4 text-amber-700" />
                ) : (
                  <Wifi className="w-4 h-4 text-teal-700" />
                )}
                <h2 className="text-sm font-semibold text-slate-900">
                  Forzar modo sin conexión
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Usa únicamente los diccionarios descargados en tu móvil (ideal si hay poca señal).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.forcedOfflineMode}
              onClick={() =>
                onUpdateSettings({ forcedOfflineMode: !settings.forcedOfflineMode })
              }
              className={`min-h-[44px] min-w-[64px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                settings.forcedOfflineMode
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {settings.forcedOfflineMode ? 'Activo' : 'No'}
            </button>
          </div>

          <div className="p-4 flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-teal-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Leer traducciones en voz alta automáticamente
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Reproduce el audio al instante después de cada traducción sin pulsar "Escuchar".
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoSpeak}
              onClick={() => onUpdateSettings({ autoSpeak: !settings.autoSpeak })}
              className={`min-h-[44px] min-w-[64px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                settings.autoSpeak
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {settings.autoSpeak ? 'Activo' : 'No'}
            </button>
          </div>
        </section>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900">
            {errorMsg}
          </div>
        )}

        {/* Downloadable Language Packs */}
        <section className="space-y-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Paquetes de idiomas sin conexión
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {summaries.map((summary) => {
              const downloaded = offlinePacks[summary.lang];
              const isDownloading = downloadingLang === summary.lang;
              const meta = LANGUAGES[summary.lang];

              return (
                <article
                  key={summary.lang}
                  className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {summary.nameEs}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {meta.nativeName} · {meta.subtitleEs}
                        </p>
                      </div>
                      {downloaded && (
                        <CheckCircle2
                          className="w-5 h-5 text-teal-700 shrink-0"
                          aria-label="Descargado"
                        />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 pt-1">
                      <span className="font-mono tabular-nums">
                        {summary.phrasesCount} frases clínicas
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {summary.glossaryCount} términos
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatKb(downloaded ? downloaded.sizeBytes : summary.estimatedBytes)}
                      </span>
                    </div>

                    {downloaded && (
                      <p className="text-xs text-teal-800 font-medium">
                        Guardado para uso sin conexión
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    {downloaded ? (
                      <>
                        <button
                          type="button"
                          disabled={isDownloading || !isNetworkOnline}
                          onClick={() => void handleDownload(summary.lang)}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5"
                        >
                          <Download className="w-4 h-4" />
                          <span>{isDownloading ? 'Actualizando...' : 'Actualizar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeletePack(summary.lang)}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-600 text-xs font-medium flex items-center gap-1.5"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Eliminar</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isDownloading || !isNetworkOnline}
                        onClick={() => void handleDownload(summary.lang)}
                        className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {!isNetworkOnline
                            ? 'Requiere conexión para descargar'
                            : isDownloading
                              ? 'Descargando paquete...'
                              : 'Descargar para usar sin conexión'}
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* PWA Installation Card */}
        <section className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Acceso directo en el móvil
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Instala MatronaVoz en tu teléfono para abrirla al instante y conservar el modo sin conexión.
            </p>
          </div>
          <div className="shrink-0">
            <PWAInstallButton />
          </div>
        </section>
      </div>
    </div>
  );
};
