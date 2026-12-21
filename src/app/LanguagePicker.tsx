import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n/i18n.ts';
import { isLanguage, LANGUAGES } from '../i18n/languages.ts';
import './LanguagePicker.scss';

export function LanguagePicker() {
  const { t, i18n } = useTranslation();

  return (
    <label className="language-picker">
      <span>{t('settings.language')}</span>
      <select
        value={i18n.resolvedLanguage}
        onChange={(e) => {
          if (isLanguage(e.target.value)) void setLanguage(e.target.value);
        }}
      >
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <option key={code} value={code} lang={code}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
