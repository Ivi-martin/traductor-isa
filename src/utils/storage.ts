import type {
  AppSettings,
  ConversationSession,
  LanguageCode,
  OfflineLanguagePack,
  PatientLanguageCode,
  SpeakerRole,
} from '../types/translator.ts';

const DB_NAME = 'matronavoz_db';
const DB_VERSION = 2;
const STORE_PACKS = 'offline_packs';
const STORE_CONVERSATIONS = 'conversations';
const STORE_TTS = 'tts_cache';
const STORE_SETTINGS = 'settings';
const STORE_TRANSLATIONS = 'translation_cache';

const SETTINGS_KEY = 'app_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  preferredPatientLang: 'en',
  autoDetectSpeech: true,
  autoSpeak: false,
  forcedOfflineMode: false,
};

export interface CachedTranslationEntry {
  key: string;
  detectedLanguage: LanguageCode;
  targetLanguage: LanguageCode;
  speakerRole: SpeakerRole;
  originalText: string;
  translatedText: string;
  transliteration?: string;
  clinicalNote?: string;
  savedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PACKS)) {
        db.createObjectStore(STORE_PACKS, { keyPath: 'lang' });
      }
      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TTS)) {
        db.createObjectStore(STORE_TTS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_TRANSLATIONS)) {
        db.createObjectStore(STORE_TRANSLATIONS, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open error'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
  });
}

export async function getAllOfflinePacks(): Promise<Record<PatientLanguageCode, OfflineLanguagePack>> {
  const result = {} as Record<PatientLanguageCode, OfflineLanguagePack>;
  try {
    const rows = await withStore<OfflineLanguagePack[]>(STORE_PACKS, 'readonly', (s) => s.getAll());
    for (const pack of rows) {
      result[pack.lang] = pack;
    }
  } catch {
    try {
      const raw = localStorage.getItem('matronavoz_packs');
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
  }
  return result;
}

export async function saveOfflinePack(pack: OfflineLanguagePack): Promise<void> {
  try {
    await withStore(STORE_PACKS, 'readwrite', (s) => s.put(pack));
  } catch {
    const existing = await getAllOfflinePacks();
    existing[pack.lang] = pack;
    localStorage.setItem('matronavoz_packs', JSON.stringify(existing));
  }
}

export async function deleteOfflinePack(lang: PatientLanguageCode): Promise<void> {
  try {
    await withStore(STORE_PACKS, 'readwrite', (s) => s.delete(lang));
  } catch {
    const existing = await getAllOfflinePacks();
    delete existing[lang];
    localStorage.setItem('matronavoz_packs', JSON.stringify(existing));
  }
}

export async function getAllConversations(): Promise<ConversationSession[]> {
  try {
    const rows = await withStore<ConversationSession[]>(STORE_CONVERSATIONS, 'readonly', (s) =>
      s.getAll()
    );
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    try {
      const raw = localStorage.getItem('matronavoz_conversations');
      if (!raw) return [];
      const rows = JSON.parse(raw) as ConversationSession[];
      return rows.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      return [];
    }
  }
}

export async function saveConversation(session: ConversationSession): Promise<void> {
  try {
    await withStore(STORE_CONVERSATIONS, 'readwrite', (s) => s.put(session));
  } catch {
    const all = await getAllConversations();
    const filtered = all.filter((c) => c.id !== session.id);
    filtered.unshift(session);
    localStorage.setItem('matronavoz_conversations', JSON.stringify(filtered.slice(0, 50)));
  }
}

export async function deleteConversation(id: string): Promise<void> {
  try {
    await withStore(STORE_CONVERSATIONS, 'readwrite', (s) => s.delete(id));
  } catch {
    const all = await getAllConversations();
    localStorage.setItem(
      'matronavoz_conversations',
      JSON.stringify(all.filter((c) => c.id !== id))
    );
  }
}

export async function getCachedTtsAudio(key: string): Promise<{ audioBase64: string; mimeType: string } | null> {
  try {
    const row = await withStore<{ key: string; audioBase64: string; mimeType: string } | undefined>(
      STORE_TTS,
      'readonly',
      (s) => s.get(key)
    );
    return row ? { audioBase64: row.audioBase64, mimeType: row.mimeType } : null;
  } catch {
    return null;
  }
}

export async function saveCachedTtsAudio(
  key: string,
  audioBase64: string,
  mimeType: string
): Promise<void> {
  try {
    await withStore(STORE_TTS, 'readwrite', (s) =>
      s.put({ key, audioBase64, mimeType, savedAt: Date.now() })
    );
  } catch {
    // non-fatal cache write
  }
}

function makeTranslationCacheKey(
  patientLang: PatientLanguageCode,
  sourceLang: LanguageCode | 'auto',
  text: string
): string {
  return `${patientLang}::${sourceLang}::${text.trim().toLowerCase()}`;
}

export async function getCachedTranslation(
  patientLang: PatientLanguageCode,
  sourceLang: LanguageCode | 'auto',
  text: string
): Promise<CachedTranslationEntry | null> {
  try {
    const key = makeTranslationCacheKey(patientLang, sourceLang, text);
    const row = await withStore<CachedTranslationEntry | undefined>(
      STORE_TRANSLATIONS,
      'readonly',
      (s) => s.get(key)
    );
    return row || null;
  } catch {
    return null;
  }
}

export async function saveCachedTranslation(
  patientLang: PatientLanguageCode,
  sourceLang: LanguageCode | 'auto',
  entry: Omit<CachedTranslationEntry, 'key' | 'savedAt'>
): Promise<void> {
  try {
    const key = makeTranslationCacheKey(patientLang, sourceLang, entry.originalText);
    await withStore(STORE_TRANSLATIONS, 'readwrite', (s) =>
      s.put({ ...entry, key, savedAt: Date.now() })
    );
  } catch {
    // non-fatal cache write
  }
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const row = await withStore<{ key: string; value: AppSettings } | undefined>(
      STORE_SETTINGS,
      'readonly',
      (s) => s.get(SETTINGS_KEY)
    );
    return row ? { ...DEFAULT_SETTINGS, ...row.value } : DEFAULT_SETTINGS;
  } catch {
    try {
      const raw = localStorage.getItem('matronavoz_settings');
      return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    await withStore(STORE_SETTINGS, 'readwrite', (s) =>
      s.put({ key: SETTINGS_KEY, value: settings })
    );
  } catch {
    localStorage.setItem('matronavoz_settings', JSON.stringify(settings));
  }
}
