import crypto from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Local-disk storage provider (Q3 default). Keys are random basenames so a
 * client-supplied name can never escape the root directory.
 */
export function createLocalStorageProvider(rootDir) {
  return {
    name: 'local',
    rootDir,
    async save(buffer, { extension }) {
      await mkdir(rootDir, { recursive: true });
      const key = `${crypto.randomBytes(16).toString('hex')}${extension}`;
      await writeFile(path.join(rootDir, key), buffer, { flag: 'wx' });
      return { key };
    },
    async remove(key) {
      if (!key) return;
      await unlink(path.join(rootDir, path.basename(key))).catch(() => {});
    },
    serveTarget(key) {
      return { filename: path.basename(key), rootDir };
    },
    absolutePath(key) {
      return path.join(rootDir, path.basename(key));
    },
  };
}

export default createLocalStorageProvider;
