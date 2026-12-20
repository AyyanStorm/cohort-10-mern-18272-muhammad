import env from '../config/env.js';
import { createLocalStorageProvider } from './localStorageProvider.js';

const PROVIDERS = {
  local: () => createLocalStorageProvider(env.uploadDir),
};

export function createStorageProvider(name = env.storageProvider) {
  const factory = PROVIDERS[name];
  if (!factory) {
    throw new Error(`Unsupported STORAGE_PROVIDER "${name}" (supported: ${Object.keys(PROVIDERS).join(', ')})`);
  }
  return factory();
}

const storageProvider = createStorageProvider();
export default storageProvider;
