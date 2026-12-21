import { useTranslation } from 'react-i18next';
import { APP_NAME } from '../i18n/i18n.ts';
import { LanguagePicker } from './LanguagePicker.tsx';
import { UpdateBanner } from './UpdateBanner.tsx';

export function App() {
  const { t } = useTranslation();

  return (
    <main className="app">
      <h1>{APP_NAME}</h1>
      <p>{t('app.tagline')}</p>
      <LanguagePicker />
      <UpdateBanner />
    </main>
  );
}
