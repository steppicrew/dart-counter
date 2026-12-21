import { describe, expect, it } from 'vitest';
import { de } from './de.ts';
import { en } from './en.ts';
import { LANGUAGES, type Language } from './languages.ts';

// The type system already enforces the same keys. These catch what it cannot:
// empty strings and placeholders that differ between languages.

const all: Record<Language, object> = { en, de };

function leaves(obj: object, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([k, v]): [string, string][] =>
    typeof v === 'string' ? [[prefix + k, v]] : leaves(v as object, `${prefix}${k}.`),
  );
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)[^}]*\}\}/g)].map((m) => m[1]).sort();

const english = new Map(leaves(en));

describe.each(Object.keys(LANGUAGES) as Language[])('%s', (lang) => {
  const messages = leaves(all[lang]);

  it('has exactly the English keys', () => {
    expect(messages.map(([k]) => k).sort()).toEqual([...english.keys()].sort());
  });

  it.each(messages)('%s is non-empty and keeps the English placeholders', (key, text) => {
    expect(text.trim()).not.toBe('');
    expect(placeholders(text)).toEqual(placeholders(english.get(key) ?? ''));
  });
});
