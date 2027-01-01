// Before the first paint, so a dark page never flashes white. Same rule as src/lib/theme.ts.
// A file of its own: the security policy in nginx.conf runs no scripts written inside the page.
const theme = localStorage.getItem('theme');
document.documentElement.dataset.theme =
  theme === 'dark' || (theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    ? 'dark'
    : 'light';
