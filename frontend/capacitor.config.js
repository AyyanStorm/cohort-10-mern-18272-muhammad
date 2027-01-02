import { resolveMobileConfig } from './src/utils/mobileConfig.js';

const resolved = resolveMobileConfig(process.env);

// Capacitor's CLI loads capacitor.config.js through CJS require(); Node returns
// the ESM module namespace to it, so the top-level named exports are what the
// CLI reads, while the default export stays convenient for tests/tooling.
export const appId = resolved.appId;
export const appName = resolved.appName;
export const webDir = resolved.webDir;
export const server = resolved.server;
export const plugins = {
  SplashScreen: {
    launchShowDuration: 600,
    backgroundColor: '#111315',
    showSpinner: false,
  },
  LocalNotifications: {
    smallIcon: 'ic_stat_memospace',
    iconColor: '#E16A3A',
  },
};

export default {
  appId,
  appName,
  webDir,
  ...(server ? { server } : {}),
  plugins,
};
