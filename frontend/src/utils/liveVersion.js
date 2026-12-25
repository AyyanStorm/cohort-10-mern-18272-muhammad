const VERSION_PATTERN = /^[A-Za-z0-9._:+ -]{1,128}$/;

export function parseVersionText(text) {
  if (typeof text !== 'string') return '';
  const first = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  return first || '';
}

export function isValidVersion(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return VERSION_PATTERN.test(trimmed);
}

export function shouldReloadForVersion(current, latest) {
  return Boolean(current && latest && current !== latest);
}

/**
 * Watches the deployed build marker. Checks run only on app resume/foreground;
 * a 404, network error, HTML SPA fallback or identical value is ignored.
 */
export function createVersionWatcher({
  fetchImpl = fetch,
  reload = () => window.location.reload(),
} = {}) {
  let current = '';
  let primed = false;
  let inFlight = false;
  let stopped = false;

  async function readLatest() {
    const response = await fetchImpl('/version.txt', { cache: 'no-store' });
    if (!response || !response.ok) return '';
    const parsed = parseVersionText(await response.text());
    return isValidVersion(parsed) ? parsed : '';
  }

  async function prime() {
    if (stopped || primed) return current;
    try {
      const latest = await readLatest();
      if (latest) {
        current = latest;
        primed = true;
      }
    } catch {
      // Offline or blocked request: no baseline, checks stay inactive.
    }
    return current;
  }

  async function check() {
    if (stopped || inFlight || !primed) return false;
    inFlight = true;
    try {
      const latest = await readLatest();
      if (stopped || !shouldReloadForVersion(current, latest)) return false;
      current = latest;
      reload();
      return true;
    } catch {
      return false;
    } finally {
      inFlight = false;
    }
  }

  function stop() {
    stopped = true;
  }

  return {
    prime,
    check,
    stop,
    getCurrent: () => current,
  };
}

export default createVersionWatcher;
