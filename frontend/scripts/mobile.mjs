#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveMobileConfig } from '../src/utils/mobileConfig.js';

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(frontendDir, '..');
const ALLOWED_KEYS = ['CAPACITOR_SERVER_URL', 'CAPACITOR_APP_URL', 'VITE_API_PROXY_TARGET'];

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const values = {};
  const text = fs.readFileSync(filePath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    if (!ALLOWED_KEYS.includes(key)) continue;
    let value = raw.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function buildEnv(extra = {}) {
  const fromFile = loadDotEnv(path.join(repoRoot, '.env'));
  const env = { ...process.env };
  for (const key of ALLOWED_KEYS) {
    if ((env[key] === undefined || env[key] === '') && fromFile[key] !== undefined) {
      env[key] = fromFile[key];
    }
  }
  return { ...env, ...extra };
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function binary(name) {
  const suffix = process.platform === 'win32' ? '.cmd' : '';
  return path.join(frontendDir, 'node_modules', '.bin', `${name}${suffix}`);
}

function ensureBuild(env) {
  const indexFile = path.join(frontendDir, 'dist', 'index.html');
  if (fs.existsSync(indexFile)) return;
  console.log('Frontend build missing; running npm run build first...');
  const result = spawnSync('npm', ['run', 'build'], {
    cwd: frontendDir,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) fail('Frontend build failed.');
}

function requireLiveConfig(env) {
  if (!String(env.CAPACITOR_SERVER_URL || env.CAPACITOR_APP_URL || '').trim()) {
    fail(
      'No live URL configured. Set CAPACITOR_APP_URL (deployed origin) or CAPACITOR_SERVER_URL (dev) in the repo-root .env or environment before syncing.',
    );
  }
  try {
    resolveMobileConfig(env);
  } catch (error) {
    fail(error.message);
  }
}

function syncAndroid(env) {
  requireLiveConfig(env);
  ensureBuild(env);
  console.log('Syncing Capacitor Android project...');
  const result = spawnSync(binary('cap'), ['sync', 'android'], {
    cwd: frontendDir,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function lanIpv4() {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) return entry.address;
    }
  }
  return null;
}

function waitForHttp(url, timeoutMs = 20000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    function attempt() {
      const request = http.get(url, (response) => {
        response.resume();
        resolve();
      });
      request.on('error', () => {
        if (Date.now() - started >= timeoutMs) reject(new Error(`Timed out waiting for ${url}`));
        else setTimeout(attempt, 400);
      });
      request.setTimeout(1500, () => request.destroy());
    }
    attempt();
  });
}

async function live(args) {
  const baseEnv = buildEnv();
  const useDevice = args.includes('--device');
  let devUrl = String(baseEnv.CAPACITOR_SERVER_URL || '').trim();
  if (!devUrl) {
    if (useDevice) {
      const ip = lanIpv4();
      if (!ip) fail('Could not find a LAN IPv4 address for --device.');
      devUrl = `http://${ip}:5173`;
    } else {
      devUrl = 'http://10.0.2.2:5173';
    }
  }
  try {
    resolveMobileConfig({ CAPACITOR_SERVER_URL: devUrl });
  } catch (error) {
    fail(error.message);
  }

  const env = { ...baseEnv, CAPACITOR_SERVER_URL: devUrl };
  ensureBuild(env);
  console.log(`Starting Vite for mobile live reload (device URL: ${devUrl})...`);
  const vite = spawn(binary('vite'), ['--host', '0.0.0.0', '--port', '5173'], {
    cwd: frontendDir,
    env,
    stdio: 'inherit',
  });

  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    if (!vite.killed) vite.kill('SIGTERM');
  }
  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    await waitForHttp('http://127.0.0.1:5173/');
    syncAndroid(env);
    console.log('Launching Android app...');
    const result = spawnSync(binary('cap'), ['run', 'android'], {
      cwd: frontendDir,
      env,
      stdio: 'inherit',
    });
    cleanup();
    process.exit(result.status ?? 1);
  } catch (error) {
    cleanup();
    fail(error.message);
  }
}

const helpText = `Usage: node scripts/mobile.mjs <command> [options]

Commands:
  sync     Validate the live URL, build dist if needed, and run cap sync android
  run      sync, then run the Android app with cap run android
  live     Start Vite on 0.0.0.0:5173 and sync/run the Android app against it
           (emulator uses http://10.0.2.2:5173; add --device for the host LAN IPv4)
  --help   Show this help

Configuration:
  Reads CAPACITOR_SERVER_URL, CAPACITOR_APP_URL and VITE_API_PROXY_TARGET
  from the repo-root .env (environment variables win). Never prints .env values.
  Switching between dev and deployed URLs requires re-running sync/run because
  Capacitor bakes server.url into the app during sync.`;

const [command = '', ...rest] = process.argv.slice(2);

if (command === '--help' || command === '-h') {
  console.log(helpText);
  process.exit(0);
}

if (command === 'sync') {
  syncAndroid(buildEnv());
} else if (command === 'run') {
  const env = buildEnv();
  syncAndroid(env);
  const result = spawnSync(binary('cap'), ['run', 'android'], {
    cwd: frontendDir,
    env,
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
} else if (command === 'live') {
  await live(rest);
} else {
  console.error(`Unknown command: ${command || '(none)'}\n`);
  console.error(helpText);
  process.exit(1);
}
