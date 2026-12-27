import { useTranslation } from 'react-i18next';

/** The name as typed, or "Player n". */
export function usePlayerName(): (name: string, i: number) => string {
  const { t } = useTranslation();
  return (name, i) => name.trim() || t('setup.playerN', { n: i + 1 });
}
