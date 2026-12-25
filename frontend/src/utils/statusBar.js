export function statusBarForTheme(theme) {
  if (theme === 'light') return { style: 'LIGHT', color: '#F5F3EE' };
  return { style: 'DARK', color: '#111315' };
}

export default statusBarForTheme;
