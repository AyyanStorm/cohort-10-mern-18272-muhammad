import { useEffect, useState } from 'react';

const DARK_STOPS = [
  { color: '#0b0d0f', position: 0 },
  { color: '#14171a', position: 0.34 },
  { color: '#1d130f', position: 0.56 },
  { color: '#472216', position: 0.78 },
  { color: '#121416', position: 1 },
];

const LIGHT_STOPS = [
  { color: '#f7f5f0', position: 0 },
  { color: '#f1ece3', position: 0.38 },
  { color: '#f6ddcc', position: 0.62 },
  { color: '#f2e8dc', position: 0.82 },
  { color: '#f5f3ee', position: 1 },
];

function readTheme() {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

/**
 * WebGPU ambient backdrop powered by the `shaders` engine.
 * The existing CSS gradient (body::before) is always rendered beneath it as a
 * fallback; this layer fades in only after a real WebGPU adapter + device are
 * found and the shader compiles successfully. WebGPU requires a secure context
 * (HTTPS or localhost), so plain-HTTP deployments keep the CSS wash.
 */
export default function ShaderBackdrop() {
  const [theme, setTheme] = useState(readTheme);
  const [shaderApi, setShaderApi] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver(() => setTheme(readTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let idleId = null;
    let timeoutId = null;

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saveData = typeof navigator !== 'undefined' && navigator.connection?.saveData;

    if (reduceMotion || saveData || typeof navigator === 'undefined' || !navigator.gpu) {
      return undefined;
    }

    const load = async () => {
      try {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter || cancelled) return;
        // Verify a device can actually be created before loading the lazy
        // shader chunk; some browsers expose an adapter that fails to create
        // a device (or a blank/unpresented canvas), so keep the CSS wash then.
        const probeDevice = await adapter.requestDevice();
        probeDevice.destroy();
        if (cancelled) return;
        const api = await import('shaders/react');
        if (cancelled) return;
        setShaderApi(api);
      } catch {
        // WebGPU init failed — keep the CSS background.
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(() => load(), { timeout: 1500 });
    } else {
      timeoutId = window.setTimeout(load, 700);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) clearTimeout(timeoutId);
    };
  }, []);

  if (!shaderApi) return null;

  const { Shader, MeshGradient, SimplexNoise, Vignette } = shaderApi;
  const isLight = theme === 'light';

  return (
    <div
      className={`memo-shader-backdrop${ready ? ' memo-shader-backdrop--ready' : ''}`}
      aria-hidden="true"
    >
      <Shader
        className="memo-shader-backdrop__canvas"
        disableTelemetry
        onReady={() => setReady(true)}
        onUnavailable={() => setShaderApi(null)}
      >
        <MeshGradient
          stops={isLight ? LIGHT_STOPS : DARK_STOPS}
          colorSpace="oklab"
          count={6}
          smoothness={2.6}
          variation={0.22}
          swirl={0.12}
          drift={0.48}
          wrapping={0}
          speed={0.3}
          seed={7}
        />
        <SimplexNoise
          colorA={isLight ? '#ffffff' : '#f3f0ea'}
          colorB={isLight ? '#e8d5c4' : '#e16a3a'}
          colorSpace="oklab"
          scale={2.6}
          balance={0.1}
          contrast={0.2}
          opacity={isLight ? 0.04 : 0.07}
          blendMode="softLight"
          speed={0.18}
          seed={11}
        />
        <Vignette
          color={isLight ? '#e8dfd2' : '#000000'}
          radius={0.74}
          intensity={isLight ? 0.16 : 0.32}
        />
      </Shader>
    </div>
  );
}
