import { create } from 'zustand';
import { colourBars } from '../native/screen.ts';
import { readTheme, saveTheme, type Theme } from '../storage/theme.ts';

const phoneIsLight = window.matchMedia('(prefers-color-scheme: light)');

export const useTheme = create<{ theme: Theme }>()(() => ({ theme: readTheme() }));

/** The colours are in vars.scss; what lies around the page (the browser's or phone's bars) follows. */
function apply(): void {
  const { theme } = useTheme.getState();
  const light = theme === 'light' || (theme === 'auto' && phoneIsLight.matches);
  const root = document.documentElement;
  root.dataset.theme = light ? 'light' : 'dark';
  const background = getComputedStyle(root).getPropertyValue('--color-bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
  colourBars(background, light);
}

/** Before the first render, or the app flashes in the wrong colours. */
export function startTheme(): void {
  apply();
  phoneIsLight.addEventListener('change', apply);
}

export function setTheme(theme: Theme): void {
  saveTheme(theme);
  useTheme.setState({ theme });
  apply();
}
