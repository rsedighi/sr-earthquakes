'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { trackAction } from '@/lib/telemetry';
import { useUnits } from '@/lib/unit-context';
import { earthquakeShareCopy, shareCardUrl } from '@/lib/share-copy';

export type ShareMethod = 'native' | 'x' | 'facebook' | 'nextdoor' | 'copy' | 'download';

interface ShareQuakeOptions {
  id: string;
  url: string;
  magnitude: number;
  place: string;
  landmark?: string | null;
  timestamp: number;
  source: string;
}

const CARD_WAIT_MS = 700;

/** Sharing for one quake: native sheet with the picture card, direct links, copy, and tracking. */
export function useShareQuake({ id, url, magnitude, place, landmark, timestamp, source }: ShareQuakeOptions) {
  const { unitSystem } = useUnits();
  const [copied, setCopied] = useState(false);
  const { title, text } = earthquakeShareCopy({ magnitude, place, landmark, timestamp }, unitSystem);
  const cardUrl = shareCardUrl(id, { square: true, unitSystem });
  const card = useRef<Promise<File | null> | null>(null);

  // Load the card early: Safari refuses to open the share sheet if a tap is
  // followed by a slow download.
  useEffect(() => {
    card.current = null;
    if (!navigator.canShare) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      card.current = fetch(cardUrl, { signal: controller.signal })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((blob) => new File([blob], `earthquake-${id}.png`, { type: 'image/png' }))
        .catch(() => null); // a link-only share still unfurls via og:image
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cardUrl, id]);

  const track = useCallback(
    (method: ShareMethod, completed = false) => trackAction(completed ? 'share_completed' : 'share_started', { method, source }),
    [source],
  );

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    track('copy', true);
  };

  const share = async () => {
    track('native');
    try {
      if (!navigator.share) throw new Error('unsupported');
      const payload: ShareData = { title, text, url };
      const file = await Promise.race([card.current, new Promise<null>((resolve) => setTimeout(() => resolve(null), CARD_WAIT_MS))]);
      if (file && navigator.canShare?.({ files: [file] })) payload.files = [file];
      await navigator.share(payload);
      track('native', true);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      await copy(`${text} ${url}`);
    }
  };

  const enc = encodeURIComponent;
  const links: Array<{ method: ShareMethod; href: string; label: string }> = [
    { method: 'x', href: `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`, label: 'Share on X' },
    { method: 'facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`, label: 'Share on Facebook' },
    { method: 'nextdoor', href: `https://nextdoor.com/share/?url=${enc(url)}&title=${enc(title)}`, label: 'Share on Nextdoor' },
  ];

  return { title, copied, share, copyLink: () => copy(url), links, track };
}
