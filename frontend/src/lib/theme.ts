export type Theme = 'light' | 'dark' | 'auto';

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

export const getTheme = () => (localStorage.getItem('theme') as Theme | null) ?? 'light';

const paint = () => {
  const theme = getTheme();
  const isDark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
};

/** Kept on this device too, so the next visit is painted right before anything loads */
export const setTheme = (theme: Theme) => {
  localStorage.setItem('theme', theme);
  paint();
};

systemDark.addEventListener('change', paint);
