import { useEffect, useMemo, useState } from 'react';
import { Footer } from './components/Footer.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { OfflineLanguagesView } from './components/OfflineLanguagesView.tsx';
import { PhrasebookView } from './components/PhrasebookView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { TranslatorView } from './components/TranslatorView.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { buildOfflinePack, LANGUAGES } from './data/clinicalData.ts';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import type {
  AppSettings,
  ClinicalPhrase,
  ConversationSession,
  OfflineLanguagePack,
  PatientLanguageCode,
  TranslationMessage,
} from './types/translator.ts';
import {
  DEFAULT_SETTINGS,
  deleteConversation,
  deleteOfflinePack,
  getAllConversations,
  getAllOfflinePacks,
  loadSettings,
  saveConversation,
  saveOfflinePack,
  saveSettings,
} from './utils/storage.ts';

function createBlankSession(patientLang: PatientLanguageCode): ConversationSession {
  const now = Date.now();
  const timeStr = new Date(now).toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    id: crypto.randomUUID(),
    title: `Consulta · ${LANGUAGES[patientLang].nameEs} · ${timeStr}`,
    patientLang,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export default function App() {
  const isNetworkOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<ActiveTab>('traducir');
  const [showWelcome, setShowWelcome] = useState<boolean>(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [offlinePacks, setOfflinePacks] = useState<
    Record<PatientLanguageCode, OfflineLanguagePack>
  >({} as Record<PatientLanguageCode, OfflineLanguagePack>);
  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [hasBackend, setHasBackend] = useState<boolean>(true);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      const [loadedSettings, loadedPacks, loadedSessions] = await Promise.all([
        loadSettings(),
        getAllOfflinePacks(),
        getAllConversations(),
      ]);

      let backendAvailable = false;
      if (navigator.onLine) {
        try {
          const healthRes = await fetch('./api/health', { cache: 'no-store' });
          if (healthRes.ok) {
            const healthJson = (await healthRes.json()) as { ok?: boolean };
            backendAvailable = Boolean(healthJson.ok);
          }
        } catch {
          backendAvailable = false;
        }
      }

      if (!mounted) return;
      setHasBackend(backendAvailable);
      setSettings(loadedSettings);
      setOfflinePacks(loadedPacks);

      if (loadedSessions.length > 0) {
        setSessions(loadedSessions);
        setActiveSessionId(loadedSessions[0].id);
      } else {
        const fresh = createBlankSession(loadedSettings.preferredPatientLang);
        setSessions([fresh]);
        setActiveSessionId(fresh.id);
      }
      setIsReady(true);
    }
    void hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  const activeSession = useMemo(() => {
    return (
      sessions.find((s) => s.id === activeSessionId) ||
      sessions[0] ||
      createBlankSession(settings.preferredPatientLang)
    );
  }, [sessions, activeSessionId, settings.preferredPatientLang]);

  const patientLang = activeSession.patientLang;
  const isOfflineMode = !isNetworkOnline || settings.forcedOfflineMode || !hasBackend;
  const downloadedCount = Object.keys(offlinePacks).length;

  const handleUpdateSettings = (partial: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      void saveSettings(next);
      return next;
    });
  };

  const handleChangePatientLang = (lang: PatientLanguageCode) => {
    handleUpdateSettings({ preferredPatientLang: lang });
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSession.id) return s;
        const updated: ConversationSession = {
          ...s,
          patientLang: lang,
          title:
            s.messages.length === 0
              ? `Consulta · ${LANGUAGES[lang].nameEs} · ${new Date(s.createdAt).toLocaleTimeString(
                  'es-ES',
                  { hour: '2-digit', minute: '2-digit' }
                )}`
              : s.title,
          updatedAt: Date.now(),
        };
        if (updated.messages.length > 0) {
          void saveConversation(updated);
        }
        return updated;
      })
    );
  };

  const handleAddMessage = (msg: TranslationMessage) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === activeSession.id);
      const baseList = exists ? prev : [activeSession, ...prev];
      const nextList = baseList.map((s) => {
        if (s.id !== activeSession.id) return s;
        const updated: ConversationSession = {
          ...s,
          messages: [...s.messages, msg],
          updatedAt: msg.timestamp,
        };
        void saveConversation(updated);
        return updated;
      });
      return [...nextList].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  };

  const handleNewSession = () => {
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      const refreshed: ConversationSession = {
        ...existingEmpty,
        patientLang,
        updatedAt: Date.now(),
      };
      setSessions((prev) => prev.map((s) => (s.id === existingEmpty.id ? refreshed : s)));
      setActiveSessionId(existingEmpty.id);
      setActiveTab('traducir');
      return;
    }

    const fresh = createBlankSession(patientLang);
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setActiveTab('traducir');
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    setActiveTab('traducir');
  };

  const handleRenameSession = (id: string, title: string) => {
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const updated = { ...s, title };
        if (updated.messages.length > 0) {
          void saveConversation(updated);
        }
        return updated;
      })
    );
  };

  const handleDeleteSession = (id: string) => {
    void deleteConversation(id);
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createBlankSession(settings.preferredPatientLang);
        setActiveSessionId(fresh.id);
        return [fresh];
      }
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSendPhraseToChat = (phrase: ClinicalPhrase) => {
    const tr = phrase.translations[patientLang];
    const msg: TranslationMessage = {
      id: crypto.randomUUID(),
      role: 'matrona',
      originalText: phrase.es,
      translatedText: tr.text,
      transliteration: tr.transliteration,
      sourceLang: 'es',
      targetLang: patientLang,
      detectedAuto: false,
      isOffline: isOfflineMode,
      offlineMatchType: isOfflineMode ? 'exact' : undefined,
      timestamp: Date.now(),
    };
    handleAddMessage(msg);
    setActiveTab('traducir');
  };

  const handleDownloadPack = async (lang: PatientLanguageCode) => {
    let pack: OfflineLanguagePack | null = null;
    if (hasBackend && isNetworkOnline) {
      try {
        const res = await fetch(`./api/offline-packs/${lang}`);
        if (res.ok) {
          pack = (await res.json()) as OfflineLanguagePack;
        }
      } catch {
        pack = null;
      }
    }
    if (!pack) {
      pack = buildOfflinePack(lang);
    }
    pack.downloadedAt = Date.now();
    await saveOfflinePack(pack);
    setOfflinePacks((prev) => ({ ...prev, [lang]: pack! }));
  };

  const handleDeletePack = async (lang: PatientLanguageCode) => {
    await deleteOfflinePack(lang);
    setOfflinePacks((prev) => {
      const next = { ...prev };
      delete next[lang];
      return next;
    });
  };

  if (!isReady) {
    return (
      <div className="h-[100dvh] flex items-center justify-center bg-[#F7F8FA] text-slate-600 text-sm">
        Cargando MatronaVoz...
      </div>
    );
  }

  if (showWelcome) {
    return <WelcomeScreen onEnterApp={() => setShowWelcome(false)} />;
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F7F8FA] text-slate-900 overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isOfflineMode={isOfflineMode}
        isNetworkOnline={isNetworkOnline}
        onToggleForcedOffline={() =>
          handleUpdateSettings({ forcedOfflineMode: !settings.forcedOfflineMode })
        }
      />

      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'traducir' && (
          <TranslatorView
            session={activeSession}
            patientLang={patientLang}
            onChangePatientLang={handleChangePatientLang}
            onAddMessage={handleAddMessage}
            onNewSession={handleNewSession}
            isOfflineMode={isOfflineMode}
            hasBackend={hasBackend}
            offlinePacks={offlinePacks}
            autoSpeak={settings.autoSpeak}
            onGoToLanguages={() => setActiveTab('idiomas')}
          />
        )}

        {activeTab === 'frases' && (
          <PhrasebookView
            patientLang={patientLang}
            onChangePatientLang={handleChangePatientLang}
            onSendPhraseToChat={handleSendPhraseToChat}
            isOfflineMode={isOfflineMode}
          />
        )}

        {activeTab === 'historial' && (
          <HistoryView
            sessions={sessions}
            activeSessionId={activeSession.id}
            onSelectSession={handleSelectSession}
            onCreateNewSession={handleNewSession}
            onRenameSession={handleRenameSession}
            onDeleteSession={handleDeleteSession}
          />
        )}

        {activeTab === 'idiomas' && (
          <OfflineLanguagesView
            offlinePacks={offlinePacks}
            settings={settings}
            isNetworkOnline={isNetworkOnline}
            hasBackend={hasBackend}
            onDownloadPack={handleDownloadPack}
            onDeletePack={handleDeletePack}
            onUpdateSettings={handleUpdateSettings}
          />
        )}
      </main>

      <MobileBottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        downloadedCount={downloadedCount}
      />

      <Footer className="hidden lg:flex shrink-0" />
    </div>
  );
}
