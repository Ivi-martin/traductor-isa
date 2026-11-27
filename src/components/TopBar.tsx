import React from 'react';
import { Wifi, WifiOff } from 'lucide-react';

export type ActiveTab = 'traducir' | 'frases' | 'historial' | 'idiomas';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isOfflineMode: boolean;
  isNetworkOnline: boolean;
  onToggleForcedOffline: () => void;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'traducir', label: 'Traducir' },
  { id: 'frases', label: 'Frases' },
  { id: 'historial', label: 'Historial' },
  { id: 'idiomas', label: 'Idiomas' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  isOfflineMode,
  isNetworkOnline,
  onToggleForcedOffline,
}) => {
  return (
    <header className="sticky top-0 z-30 h-13 lg:h-15 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-8">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('traducir')}
        className="font-display text-lg font-bold tracking-tight text-teal-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
      >
        MatronaVoz
      </button>

      {/* Zone 2: Clean single-line text navigation links on desktop */}
      <nav aria-label="Navegación principal" className="hidden lg:flex items-center gap-7">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[44px] px-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                isActive
                  ? 'border-teal-700 text-teal-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: 1 primary connectivity / offline toggle action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onToggleForcedOffline}
          title={
            !isNetworkOnline
              ? 'Sin cobertura de red: usando paquetes descargados'
              : isOfflineMode
                ? 'Modo sin conexión activado manualmente'
                : 'En línea con traducción inteligente'
          }
          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
            isOfflineMode
              ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          {isOfflineMode ? (
            <>
              <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>{!isNetworkOnline ? 'Sin red · Offline' : 'Modo offline'}</span>
            </>
          ) : (
            <>
              <Wifi className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>En línea</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
