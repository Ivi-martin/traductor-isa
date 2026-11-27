import React from 'react';
import { BookOpen, DownloadCloud, History, Languages } from 'lucide-react';
import type { ActiveTab } from './TopBar.tsx';

interface MobileBottomNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  downloadedCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
  downloadedCount,
}) => {
  const tabs: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'traducir', label: 'Traducir', icon: Languages },
    { id: 'frases', label: 'Frases', icon: BookOpen },
    { id: 'historial', label: 'Historial', icon: History },
    {
      id: 'idiomas',
      label: downloadedCount > 0 ? `Idiomas (${downloadedCount})` : 'Idiomas',
      icon: DownloadCloud,
    },
  ];

  return (
    <nav
      aria-label="Navegación móvil"
      className="lg:hidden shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe z-30"
    >
      <div className="grid grid-cols-4 h-14">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors focus-visible:outline-2 focus-visible:outline-teal-700 ${
                isActive ? 'text-teal-800' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[11px] font-medium tracking-tight whitespace-nowrap truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
