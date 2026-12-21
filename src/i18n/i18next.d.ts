import 'i18next';
import type { en } from './en.ts';

// Typed keys: t('update.reload') is checked against the English messages.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}
