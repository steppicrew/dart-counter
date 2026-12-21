import { describe, expect, it } from 'vitest';
import { pickLanguage } from './languages.ts';

describe('pickLanguage', () => {
  it('prefers the stored choice', () => {
    expect(pickLanguage('de', ['en-US'])).toBe('de');
  });

  it('ignores a stored value that is not a supported language', () => {
    expect(pickLanguage('xx', ['de-DE'])).toBe('de');
  });

  it('matches browser languages by base code, in order', () => {
    expect(pickLanguage(null, ['de-AT', 'en'])).toBe('de');
    expect(pickLanguage(null, ['fr-FR', 'EN-gb', 'de'])).toBe('en');
  });

  it('falls back to English', () => {
    expect(pickLanguage(null, ['fr', 'it'])).toBe('en');
    expect(pickLanguage(null, [])).toBe('en');
  });
});
