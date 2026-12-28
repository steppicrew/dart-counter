import { useTranslation } from 'react-i18next';
import { THEMES } from '../storage/theme.ts';
import { SelectRow } from './SelectRow.tsx';
import { setTheme, useTheme } from './themeStore.ts';

export function ThemePicker() {
  const { t } = useTranslation();
  const theme = useTheme((s) => s.theme);
  return (
    <SelectRow
      label={t('settings.theme')}
      value={theme}
      options={THEMES.map((value) => ({ value, label: t(`settings.themes.${value}`) }))}
      onChange={setTheme}
    />
  );
}
