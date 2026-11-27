import React from 'react';

interface FooterProps {
  className?: string;
}

export const Footer: React.FC<FooterProps> = ({ className = '' }) => {
  return (
    <footer
      className={`w-full bg-slate-900 border-t border-slate-800 px-4 py-2.5 flex items-center justify-center gap-3 ${className}`}
    >
      <span className="text-xs text-slate-300 whitespace-nowrap">Desarrollado por</span>
      <img
        src="./assets/aistudio/logo-ivimoca_6074b254.png"
        alt="IviMoca"
        referrerPolicy="no-referrer"
        className="h-6 w-auto object-contain select-none"
      />
    </footer>
  );
};
