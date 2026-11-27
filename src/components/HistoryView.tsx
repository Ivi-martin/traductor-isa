import React, { useMemo, useState } from 'react';
import { ChevronRight, Edit3, MessageSquare, Plus, Search, Trash2, Check, X } from 'lucide-react';
import { LANGUAGES } from '../data/clinicalData.ts';
import type { ConversationSession } from '../types/translator.ts';
import { Footer } from './Footer.tsx';

interface HistoryViewProps {
  sessions: ConversationSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onCreateNewSession: () => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateNewSession,
  onRenameSession,
  onDeleteSession,
}) => {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const nonEmptySessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions
      .filter((s) => s.messages.length > 0 || s.id === activeSessionId)
      .filter((s) => {
        if (!q) return true;
        if (s.title.toLowerCase().includes(q)) return true;
        if (LANGUAGES[s.patientLang].nameEs.toLowerCase().includes(q)) return true;
        return s.messages.some(
          (m) =>
            m.originalText.toLowerCase().includes(q) ||
            m.translatedText.toLowerCase().includes(q)
        );
      });
  }, [sessions, activeSessionId, search]);

  const formatDate = (ts: number) => {
    const date = new Date(ts);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = date.toDateString() === yesterday.toDateString();

    const time = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    if (isToday) return `Hoy · ${time}`;
    if (isYesterday) return `Ayer · ${time}`;
    return `${date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' })} · ${time}`;
  };

  const beginEdit = (s: ConversationSession) => {
    setEditingId(s.id);
    setDraftTitle(s.title);
  };

  const commitEdit = (id: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameSession(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Historial de conversaciones
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Retoma consultas recientes o revisa traducciones anteriores.
            </p>
          </div>
          <button
            type="button"
            onClick={onCreateNewSession}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva consulta</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por idioma, sala o palabra traducida..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
          />
        </div>

        {nonEmptySessions.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              No hay conversaciones guardadas todavía.
            </p>
            <p className="text-xs text-slate-500">
              Las traducciones se guardan automáticamente aquí para facilitar el seguimiento.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {nonEmptySessions.map((s) => {
              const lastMsg = s.messages[s.messages.length - 1];
              const isCurrent = s.id === activeSessionId;
              const isEditing = editingId === s.id;

              return (
                <article
                  key={s.id}
                  className={`rounded-2xl bg-white border p-4 transition-colors ${
                    isCurrent ? 'border-teal-500' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-2 mb-1">
                          <input
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEdit(s.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="flex-1 min-h-[40px] px-3 py-1 rounded-lg border border-teal-500 text-sm text-slate-900 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => commitEdit(s.id)}
                            className="min-h-[40px] min-w-[40px] rounded-lg bg-teal-700 text-white flex items-center justify-center"
                            aria-label="Guardar nombre"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 text-slate-600 flex items-center justify-center"
                            aria-label="Cancelar edición"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <h2 className="font-display text-base font-semibold text-slate-900 truncate">
                            {s.title}
                          </h2>
                          <button
                            type="button"
                            onClick={() => beginEdit(s)}
                            aria-label="Renombrar conversación"
                            className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 mt-0.5">
                        <span className="font-medium text-teal-800">
                          {LANGUAGES[s.patientLang].nameEs}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {s.messages.length}{' '}
                          {s.messages.length === 1 ? 'mensaje' : 'mensajes'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <time className="font-mono tabular-nums">{formatDate(s.updatedAt)}</time>
                        {isCurrent && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-teal-700">Activa</span>
                          </>
                        )}
                      </div>

                      {lastMsg ? (
                        <p className="mt-2.5 text-sm text-slate-700 line-clamp-2 leading-relaxed">
                          {lastMsg.originalText} → {lastMsg.translatedText}
                        </p>
                      ) : (
                        <p className="mt-2 text-xs text-slate-400">Consulta nueva sin mensajes</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDeleteSession(s.id)}
                        aria-label="Eliminar conversación"
                        className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-500 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1 transition-colors"
                      >
                        <span>Abrir</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
      <Footer className="lg:hidden mt-4" />
    </div>
  );
};
