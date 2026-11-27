import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Footer } from './Footer.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface WelcomeScreenProps {
  onEnterApp: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onEnterApp }) => {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F7F8FA] text-slate-900">
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:px-6 lg:px-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-[auto_1fr] gap-6 lg:gap-10 items-center">
          {/* Uploaded MatronaVoz cover image */}
          <div className="mx-auto w-full max-w-[340px] sm:max-w-[380px] lg:max-w-[400px]">
            <div className="rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-md">
              <img
                src="./assets/aistudio/MatronaVoz_52480795.jpeg"
                alt="MatronaVoz — Comunicación sin barreras en tu atención maternal"
                referrerPolicy="no-referrer"
                className="w-full h-auto max-h-[58dvh] lg:max-h-[76dvh] object-contain mx-auto block"
              />
            </div>
          </div>

          {/* Entry CTA & Summary */}
          <div className="max-w-md mx-auto lg:mx-0 w-full space-y-5 text-center lg:text-left">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-teal-800">
                Español · Inglés · Francés · Marroquí (Darija) · Árabe
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 text-balance leading-tight">
                Traductor clínico para matronas en consulta y paritorio
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Traduce al instante por voz o texto con detección automática de idioma, lectura en voz alta, historial reciente y diccionarios descargables sin conexión.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={onEnterApp}
                className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] text-white font-display font-semibold text-base flex items-center justify-center gap-2.5 shadow-sm transition-all"
              >
                <span>Entrar en la aplicación</span>
                <ArrowRight className="w-5 h-5 shrink-0" />
              </button>

              <div className="flex justify-center lg:justify-start">
                <PWAInstallButton variant="primary" />
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};
