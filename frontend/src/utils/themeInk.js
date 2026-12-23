/**
 * Dark-mode ink splash.
 *
 * When the theme flips from light to dark, an irregular ink front blooms from
 * the switch that was tapped, floods the viewport, and lets the dark theme
 * settle underneath before fading away. The ink edge is a smooth closed curve
 * whose radius grows from the tap point and wobbles as it spreads, so it reads
 * as a liquid splash instead of a plain circular wipe. The overlay is visual
 * only: pointer-events: none, aria-hidden, removed afterwards, and skipped
 * entirely when the visitor prefers reduced motion (the theme still changes
 * at once).
 */

export const INK_REVEAL_MS = 520;
export const INK_FADE_START_MS = 720;
export const INK_TOTAL_MS = 1040;

const INK_POINTS = 40;

let activeInk = null;

function prefersReducedMotion() {
  if (typeof window === 'undefined') return true;
  if (typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch {
      // Ignore matchMedia failures and fall through to the environment checks.
    }
  }
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) return true;
  return false;
}

export function canPlayThemeInk() {
  return typeof document !== 'undefined' && !prefersReducedMotion();
}

export function cancelThemeInk() {
  if (!activeInk) return;
  const current = activeInk;
  activeInk = null;
  current.cancel();
}

function addInkElement(parent, className) {
  const el = document.createElement('span');
  el.className = className;
  parent.appendChild(el);
  return el;
}

function distanceToViewportEdge(x, y, angle, width, height) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let distance = Infinity;
  if (dx > 1e-6) distance = Math.min(distance, (width - x) / dx);
  else if (dx < -1e-6) distance = Math.min(distance, -x / dx);
  if (dy > 1e-6) distance = Math.min(distance, (height - y) / dy);
  else if (dy < -1e-6) distance = Math.min(distance, -y / dy);
  return Number.isFinite(distance) ? Math.max(0, distance) : 0;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function supportsPathClipPath() {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('clip-path', 'path("M 0 0 L 1 1 Z")')
  );
}

function smoothClosedPath(points) {
  const count = points.length;
  const fmt = (n) => n.toFixed(1);
  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${fmt(c1x)} ${fmt(c1y)}, ${fmt(c2x)} ${fmt(c2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`;
  }
  return `${d} Z`;
}

/** Build an organic ink splat around the tap point for progress 0..1. */
function inkClipPath(x, y, width, height, progress) {
  const eased = smoothstep(progress);
  const nearRadius = Math.max(16, Math.min(width, height) * 0.035);
  const phase = progress * Math.PI * 1.5;
  const points = [];

  for (let i = 0; i < INK_POINTS; i += 1) {
    const angle = (i / INK_POINTS) * Math.PI * 2;
    const edge = distanceToViewportEdge(x, y, angle, width, height);
    const lobes =
      Math.sin(angle * 4 + 0.6 + phase) * 0.5 +
      Math.sin(angle * 7 - 1.2 - phase * 0.6) * 0.3 +
      Math.sin(angle * 11 + 1.4 + phase * 0.3) * 0.2;
    const near = nearRadius * (1 + 0.32 * lobes);
    const far = edge * 1.16 * (1 + 0.11 * lobes);
    const radius = Math.max(2, near * (1 - eased) + far * eased);
    points.push({
      x: x + Math.cos(angle) * radius,
      y: y + Math.sin(angle) * radius,
    });
  }

  if (supportsPathClipPath()) return `path("${smoothClosedPath(points)}")`;
  return `polygon(${points.map((p) => `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`).join(', ')})`;
}

/**
 * Play the light-to-dark reveal. `onReveal` runs once the ink fully hides the
 * page so the theme can switch underneath it; reduced-motion environments
 * call it synchronously and never mount the overlay.
 */
export function playThemeInkSplash({ origin, onReveal, onComplete } = {}) {
  if (!canPlayThemeInk()) {
    onReveal?.();
    onComplete?.();
    return null;
  }

  cancelThemeInk();

  const width = window.innerWidth || 390;
  const height = window.innerHeight || 844;
  const x = Number.isFinite(origin?.x) ? Math.max(0, Math.min(width, origin.x)) : width / 2;
  const y = Number.isFinite(origin?.y) ? Math.max(0, Math.min(height, origin.y)) : height / 2;

  const overlay = document.createElement('div');
  overlay.className = 'theme-ink-splash';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.setProperty('--ink-x', `${x}px`);
  overlay.style.setProperty('--ink-y', `${y}px`);

  const ink = addInkElement(overlay, 'theme-ink-splash__ink');
  ink.style.clipPath = inkClipPath(x, y, width, height, 0);
  [1, 2, 3, 4, 5, 6].forEach((drop) => {
    addInkElement(overlay, `theme-ink-splash__droplet theme-ink-splash__droplet--${drop}`);
  });

  document.body.appendChild(overlay);

  const state = {
    cancelled: false,
    frame: 0,
    timers: [],
    cancel() {
      this.cancelled = true;
      if (this.frame && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(this.frame);
      }
      this.timers.forEach((timer) => window.clearTimeout(timer));
      this.timers = [];
      overlay.remove();
    },
  };
  activeInk = state;

  // Grow the splat edge on each frame; the reveal timer below flips the theme
  // once the splat has swallowed the viewport.
  const animateEdge = (now) => {
    if (state.cancelled) return;
    if (!state.startedAt) state.startedAt = now;
    const progress = Math.min(1, (now - state.startedAt) / INK_REVEAL_MS);
    if (progress >= 1) {
      ink.style.clipPath = 'none';
      state.frame = 0;
      return;
    }
    ink.style.clipPath = inkClipPath(x, y, width, height, progress);
    state.frame = window.requestAnimationFrame(animateEdge);
  };
  if (typeof window.requestAnimationFrame === 'function') {
    state.frame = window.requestAnimationFrame(animateEdge);
  } else {
    ink.style.clipPath = 'none';
  }

  state.timers.push(
    window.setTimeout(() => {
      if (state.cancelled) return;
      ink.style.clipPath = 'none';
      onReveal?.();
    }, INK_REVEAL_MS),
  );

  state.timers.push(
    window.setTimeout(() => {
      if (state.cancelled) return;
      overlay.classList.add('theme-ink-splash--fading');
    }, INK_FADE_START_MS),
  );

  state.timers.push(
    window.setTimeout(() => {
      if (state.cancelled) return;
      if (state.frame && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(state.frame);
        state.frame = 0;
      }
      overlay.remove();
      if (activeInk === state) activeInk = null;
      onComplete?.();
    }, INK_TOTAL_MS),
  );

  return overlay;
}
