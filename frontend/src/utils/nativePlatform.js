export function isNativeShell(win = window) {
  return Boolean(win?.Capacitor?.isNativePlatform?.());
}

export default isNativeShell;
