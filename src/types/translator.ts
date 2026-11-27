export type LanguageCode = 'es' | 'en' | 'fr' | 'ary' | 'ar';
export type PatientLanguageCode = 'en' | 'fr' | 'ary' | 'ar';
export type SpeakerRole = 'matrona' | 'paciente';
export type PhraseCategory =
  | 'triaje'
  | 'dolor'
  | 'exploracion'
  | 'parto'
  | 'posparto'
  | 'acompanante';

export interface LanguageMeta {
  code: LanguageCode;
  nameEs: string;
  nativeName: string;
  shortLabel: string;
  speechLocale: string;
  ttsLocale: string;
  isRtl: boolean;
  subtitleEs: string;
}

export interface PhraseTranslation {
  text: string;
  transliteration?: string;
}

export interface ClinicalPhrase {
  id: string;
  category: PhraseCategory;
  es: string;
  translations: Record<PatientLanguageCode, PhraseTranslation>;
}

export interface GlossaryEntry {
  es: string;
  target: string;
  transliteration?: string;
}

export interface OfflinePackSummary {
  lang: PatientLanguageCode;
  nameEs: string;
  nativeName: string;
  version: string;
  phrasesCount: number;
  glossaryCount: number;
  estimatedBytes: number;
}

export interface OfflineLanguagePack {
  lang: PatientLanguageCode;
  nameEs: string;
  nativeName: string;
  version: string;
  downloadedAt: number;
  sizeBytes: number;
  phrases: Array<{
    id: string;
    category: PhraseCategory;
    es: string;
    target: string;
    transliteration?: string;
  }>;
  glossary: GlossaryEntry[];
}

export interface TranslationMessage {
  id: string;
  role: SpeakerRole;
  originalText: string;
  translatedText: string;
  transliteration?: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  detectedAuto: boolean;
  isOffline: boolean;
  offlineMatchType?: 'exact' | 'fuzzy' | 'glossary' | 'none';
  clinicalNote?: string;
  suggestions?: Array<{ es: string; target: string; transliteration?: string }>;
  timestamp: number;
}

export interface ConversationSession {
  id: string;
  title: string;
  patientLang: PatientLanguageCode;
  createdAt: number;
  updatedAt: number;
  messages: TranslationMessage[];
}

export interface AppSettings {
  preferredPatientLang: PatientLanguageCode;
  autoDetectSpeech: boolean;
  autoSpeak: boolean;
  forcedOfflineMode: boolean;
}
