import { useEffect, useRef } from 'react';

/** Closes an overlay when Escape is pressed while it is enabled. */
export function useEscapeClose(enabled, onEscape) {
  const handlerRef = useRef(onEscape);

  useEffect(() => {
    handlerRef.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (!enabled) return undefined;
    function onKeyDown(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      handlerRef.current?.();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

export default useEscapeClose;
