import { resolveMobileConfig } from './src/utils/mobileConfig.js';

export default {
  ...resolveMobileConfig(process.env),
  plugins: {
    SplashScreen: {
      launchShowDuration: 600,
      backgroundColor: '#111315',
      showSpinner: false,
    },
  },
};
