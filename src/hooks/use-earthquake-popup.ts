'use client';

import { quakeLineInText } from '@/lib/quake-place';
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Earthquake } from '@/lib/types';
import { earthquakePagePath } from '@/lib/share-copy';

const STATE_KEY = 'quakePopup';

// Quakes opened as a popup since this document loaded, so Forward can reopen one.
const openedIds = new Set<string>();

function popupIdFrom(state: unknown): string | null {
  const id = (state as Record<string, unknown> | null)?.[STATE_KEY];
  return typeof id === 'string' ? id : null;
}

/** True while the current history entry belongs to an open quake popup. */
export function isEarthquakePopupOpen(): boolean {
  return popupIdFrom(window.history.state) !== null;
}

/**
 * Opens on a plain click only, so links keep their native behavior for
 * new-tab, new-window and download clicks.
 */
export function onPlainClick(action: () => void) {
  return (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    action();
  };
}

/**
 * State for the quake detail popup, kept in step with the address bar: opening
 * pushes /earthquake/[id], and closing goes back to the page underneath.
 * Loading that URL directly serves the full quake page.
 */
export function useEarthquakePopup() {
  const [earthquake, setEarthquake] = useState<Earthquake | null>(null);
  const lastRef = useRef<Earthquake | null>(null);
  const closingRef = useRef(false);

  const open = useCallback((eq: Earthquake) => {
    if (closingRef.current) return;
    const state = { ...window.history.state, [STATE_KEY]: eq.id };
    if (isEarthquakePopupOpen()) window.history.replaceState(state, '', earthquakePagePath(eq.id));
    else window.history.pushState(state, '', earthquakePagePath(eq.id));
    openedIds.add(eq.id);
    lastRef.current = eq;
    setEarthquake(eq);
  }, []);

  const close = useCallback(() => {
    // history.back() is async; ignore repeat clicks so we never go back twice.
    if (closingRef.current) return;
    setEarthquake(null);
    if (isEarthquakePopupOpen()) {
      closingRef.current = true;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      closingRef.current = false;
      const id = popupIdFrom(e.state);
      if (!id) setEarthquake(null);
      else if (lastRef.current?.id === id) setEarthquake(lastRef.current);
      // Forward to a popup from before a reload: load the full page instead.
      else if (!openedIds.has(id)) window.location.reload();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!earthquake) return;
    const previousTitle = document.title;
    document.title = `M${earthquake.magnitude?.toFixed(1) ?? '—'} Earthquake ${quakeLineInText(earthquake)}`;
    return () => { document.title = previousTitle; };
  }, [earthquake]);

  return { earthquake, open, close };
}
