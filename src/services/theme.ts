export type UiTheme = 'crt80s' | 'modern';

const THEME_KEY = 'mekcommand.theme';
const SCAN_KEY = 'mekcommand.scanlines';

export function getStoredTheme(): UiTheme {
  try {
    return localStorage.getItem(THEME_KEY) === 'modern' ? 'modern' : 'crt80s';
  } catch {
    return 'crt80s';
  }
}

export function getStoredScanlines(): boolean {
  try {
    return localStorage.getItem(SCAN_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function applyTheme(theme: UiTheme, scanlines: boolean): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.scanlines = scanlines ? 'on' : 'off';
  try {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem(SCAN_KEY, scanlines ? 'on' : 'off');
  } catch {
    /* ignore */
  }
}
