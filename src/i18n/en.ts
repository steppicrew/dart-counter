// English is the source language: every key starts here. The other languages are
// typed against this file, so a missing or extra key is a compile error.
// Keep the app name out of messages; it is a brand (APP_NAME) and not translated.

export const en = {
  app: {
    tagline: 'Steel-tip darts, scored by your phone cameras',
  },
  update: {
    ready: 'A new version is ready.',
    reload: 'Reload',
    later: 'Later',
  },
  settings: {
    language: 'Language',
  },
} as const;

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** Shape every translation must have: the same keys as English, any strings. */
export type Messages = Widen<typeof en>;
