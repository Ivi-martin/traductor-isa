import React, { useState } from 'react';
import { Check, Copy, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'compact';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'primary' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <p className="text-xs text-teal-700 font-medium">
        Acceso directo instalado en este dispositivo.
      </p>
    );
  }

  const handlePress = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={() => void handlePress()}
          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Smartphone className="w-4 h-4 shrink-0 text-teal-700" />
          <span>Acceso directo</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handlePress()}
          className="min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Descargar acceso directo en el móvil</span>
        </button>
      )}

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Crear acceso directo en el móvil"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 border border-slate-200 shadow-xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Crear acceso directo en el móvil
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Abre MatronaVoz como una app desde tu pantalla de inicio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
                <li>
                  Abre esta página en <strong>Safari</strong>.
                </li>
                <li>
                  Pulsa el icono <Share className="inline w-4 h-4 text-teal-700 mx-0.5" />{' '}
                  <strong>Compartir</strong> en la barra inferior.
                </li>
                <li>
                  Elige <strong>Añadir a pantalla de inicio</strong> y pulsa{' '}
                  <strong>Añadir</strong>.
                </li>
              </ol>
            ) : (
              <div className="space-y-4 text-sm text-slate-700">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">En Android (Chrome / Edge)</p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Pulsa el menú <strong>⋮</strong> arriba a la derecha y selecciona{' '}
                    <strong>Instalar aplicación</strong> o{' '}
                    <strong>Añadir a pantalla de inicio</strong>.
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900">En iPhone / iPad (Safari)</p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Pulsa <strong>Compartir</strong> abajo y selecciona{' '}
                    <strong>Añadir a pantalla de inicio</strong>.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-4 h-4 text-teal-700" />
                    <span>Enlace copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copiar enlace</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
