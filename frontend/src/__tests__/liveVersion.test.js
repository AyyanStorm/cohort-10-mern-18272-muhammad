import {
  createVersionWatcher,
  isValidVersion,
  parseVersionText,
  shouldReloadForVersion,
} from '../utils/liveVersion.js';

function response(text, ok = true) {
  return { ok, text: async () => text };
}

test('parses the first non-empty trimmed line and handles CRLF', () => {
  expect(parseVersionText('dev 2026-12-24T10:00:00Z\r\n')).toBe('dev 2026-12-24T10:00:00Z');
  expect(parseVersionText('\n\n  local-m5x2k9  \nsecond')).toBe('local-m5x2k9');
  expect(parseVersionText(null)).toBe('');
});

test('validates single-line version values and rejects HTML/empty/overlong values', () => {
  expect(isValidVersion('local-m5x2k9')).toBe(true);
  expect(isValidVersion('dev 2026-12-24T10:00:00Z')).toBe(true);
  expect(isValidVersion('<!doctype html>')).toBe(false);
  expect(isValidVersion('')).toBe(false);
  expect(isValidVersion('a'.repeat(129))).toBe(false);
  expect(isValidVersion('a'.repeat(200))).toBe(false);
});

test('reloads only when a valid distinct version differs from the baseline', () => {
  expect(shouldReloadForVersion('v1', 'v2')).toBe(true);
  expect(shouldReloadForVersion('v1', 'v1')).toBe(false);
  expect(shouldReloadForVersion('', 'v2')).toBe(false);
  expect(shouldReloadForVersion('v1', '')).toBe(false);
});

test('primes a valid baseline and reloads once when the version changes', async () => {
  let body = 'v1\r\n';
  const reload = jest.fn();
  const fetchImpl = jest.fn(async () => response(body));
  const watcher = createVersionWatcher({ fetchImpl, reload });

  expect(await watcher.check()).toBe(false);
  expect(await watcher.prime()).toBe('v1');
  expect(watcher.getCurrent()).toBe('v1');

  expect(await watcher.check()).toBe(false);
  body = 'v2';
  expect(await watcher.check()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(watcher.getCurrent()).toBe('v2');

  expect(await watcher.check()).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(fetchImpl).toHaveBeenLastCalledWith('/version.txt', { cache: 'no-store' });
});

test('an HTML 200 response never primes or reloads', async () => {
  let body = '<!doctype html><html></html>';
  const reload = jest.fn();
  const watcher = createVersionWatcher({ fetchImpl: async () => response(body), reload });

  expect(await watcher.prime()).toBe('');
  expect(watcher.getCurrent()).toBe('');
  expect(await watcher.check()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

test('non-ok responses and fetch failures leave the baseline untouched', async () => {
  let mode = 'ok';
  const reload = jest.fn();
  const watcher = createVersionWatcher({
    fetchImpl: async () => {
      if (mode === 'fail') throw new Error('network down');
      if (mode === '404') return response('not found', false);
      return response('v1');
    },
    reload,
  });
  await watcher.prime();
  mode = 'fail';
  expect(await watcher.check()).toBe(false);
  mode = '404';
  expect(await watcher.check()).toBe(false);
  expect(watcher.getCurrent()).toBe('v1');
  expect(reload).not.toHaveBeenCalled();
});

test('concurrent checks are de-duplicated while in flight', async () => {
  let resolveSecond;
  let calls = 0;
  const reload = jest.fn();
  const watcher = createVersionWatcher({
    fetchImpl: () => {
      calls += 1;
      if (calls === 1) return Promise.resolve(response('v1'));
      return new Promise((resolve) => {
        resolveSecond = resolve;
      });
    },
    reload,
  });
  await watcher.prime();
  const first = watcher.check();
  expect(await watcher.check()).toBe(false);
  resolveSecond(response('v2'));
  expect(await first).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('stop prevents later reloads', async () => {
  let body = 'v1';
  const reload = jest.fn();
  const watcher = createVersionWatcher({
    fetchImpl: async () => response(body),
    reload,
  });
  await watcher.prime();
  body = 'v2';
  watcher.stop();
  expect(await watcher.check()).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

test('a failed initial prime retries on the next check and then detects changes', async () => {
  let mode = 'fail';
  let body = 'v1';
  const reload = jest.fn();
  const watcher = createVersionWatcher({
    fetchImpl: async () => {
      if (mode === 'fail') throw new Error('offline');
      return response(body);
    },
    reload,
  });

  expect(await watcher.prime()).toBe('');
  mode = 'ok';
  expect(await watcher.check()).toBe(false);
  expect(watcher.getCurrent()).toBe('v1');
  body = 'v2';
  expect(await watcher.check()).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
});

test('start polls on an interval, skips denied ticks and stops cleanly', async () => {
  jest.useFakeTimers();
  try {
    let body = 'v1';
    let allowed = false;
    const reload = jest.fn();
    const fetchImpl = jest.fn(async () => response(body));
    const watcher = createVersionWatcher({ fetchImpl, reload });
    await watcher.prime();
    expect(watcher.start(1000, { canCheck: () => allowed })).toBe(true);
    expect(watcher.start(1000)).toBe(false);

    body = 'v2';
    await jest.advanceTimersByTimeAsync(1000);
    expect(reload).not.toHaveBeenCalled();

    allowed = true;
    await jest.advanceTimersByTimeAsync(1000);
    expect(reload).toHaveBeenCalledTimes(1);

    watcher.stop();
    body = 'v3';
    allowed = true;
    await jest.advanceTimersByTimeAsync(3000);
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
