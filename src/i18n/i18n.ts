import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { de } from './de.ts';
import { en } from './en.ts';
import { DEFAULT_LANGUAGE, LANGUAGES, pickLanguage, type Language } from './languages.ts';
import { storageKey } from '../storage/name.ts';

/** Brand name, identical in every language. */
export const APP_NAME = import.meta.env.MODE === 'next' ? 'Doublecheck Next' : 'Doublecheck';

// localStorage rather than IndexedDB: the language must be known synchronously
// before the first render, or the app flashes in the wrong language.
const STORAGE_KEY = storageKey('language');

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null; // storage disabled (private mode, policies)
  }
}

export const resources = {
  en: { translation: en },
  de: { translation: de },
} as const satisfies Record<Language, unknown>;

void i18n.use(initReactI18next).init({
  resources,
  lng: pickLanguage(readStored(), navigator.languages),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: Object.keys(LANGUAGES),
  initAsync: false, // resources are bundled; render translated text on the first frame
  interpolation: { escapeValue: false }, // React escapes already
});

function syncDocumentLang(lng: string) {
  document.documentElement.lang = lng;
}
syncDocumentLang(i18n.language);
i18n.on('languageChanged', syncDocumentLang);

export async function setLanguage(lang: Language): Promise<void> {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Not persisted, but still switch for this session.
  }
  await i18n.changeLanguage(lang);
}

export default i18n;
