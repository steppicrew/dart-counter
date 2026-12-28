import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readLanguageChoice, setLanguage, type LanguageChoice } from '../i18n/i18n.ts';
import { LANGUAGES, pickLanguage, type Language } from '../i18n/languages.ts';
import { SelectRow } from './SelectRow.tsx';

const CODES = Object.keys(LANGUAGES) as Language[];

export function LanguagePicker() {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<LanguageChoice>(readLanguageChoice);
  return (
    <SelectRow
      label={t('settings.language')}
      value={choice}
      options={[
        { value: 'auto', label: t('settings.languageAuto', { language: LANGUAGES[pickLanguage(null, navigator.languages)] }) },
        ...CODES.map((code) => ({ value: code, label: LANGUAGES[code], lang: code })),
      ]}
      onChange={(chosen) => {
        setChoice(chosen);
        void setLanguage(chosen);
      }}
    />
  );
}
