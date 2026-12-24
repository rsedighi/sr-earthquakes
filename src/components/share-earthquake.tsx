'use client';

import { Check, Copy, Share } from 'lucide-react';
import { useShareQuake } from '@/hooks/use-share-quake';
import { UnitProvider, useUnits } from '@/lib/unit-context';
import { shareCardUrl } from '@/lib/share-copy';

interface ShareEarthquakeProps {
  id: string;
  url: string;
  magnitude: number;
  place: string;
  landmark?: string | null;
  timestamp: number;
}

// "Share This Earthquake" card for the server-rendered earthquake page.
// Standalone island, so it brings its own UnitProvider (synced via localStorage).
export function ShareEarthquake(props: ShareEarthquakeProps) {
  return (
    <UnitProvider>
      <ShareEarthquakeCard {...props} />
    </UnitProvider>
  );
}

function ShareEarthquakeCard({ id, url, magnitude, place, landmark, timestamp }: ShareEarthquakeProps) {
  const { unitSystem } = useUnits();
  const { title, copied, share, copyLink, links, track } = useShareQuake({ id, url, magnitude, place, landmark, timestamp, source: 'earthquake' });
  const imageUrl = shareCardUrl(id, { unitSystem });
  const squareUrl = shareCardUrl(id, { square: true, unitSystem });

  return (
    <section>
      <h2 className="text-2xl font-bold">Ask who else felt it</h2>
      <a href={imageUrl} target="_blank" rel="noopener" className="mt-4 block overflow-hidden rounded-lg border border-white/15">
        <img src={imageUrl} alt={`Share card: ${title}`} width={1200} height={630} loading="lazy" decoding="async" className="block aspect-[1200/630] h-auto w-full" />
      </a>
      <div className="mt-3 flex gap-2.5">
        <button type="button" onClick={() => void share()} className="flex min-h-12 flex-1 items-center justify-center gap-2.5 rounded-xl bg-emerald-400 px-4 font-semibold text-emerald-950 hover:bg-emerald-300">
          <Share className="h-5 w-5" aria-hidden="true" />
          Share this earthquake
        </button>
        <button type="button" onClick={() => void copyLink()} aria-label="Copy link" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/25 hover:border-white/60">
          {copied ? <Check className="h-5 w-5 text-emerald-300" /> : <Copy className="h-5 w-5" />}
        </button>
      </div>
      <p role="status" className={copied ? 'pt-2 text-sm text-emerald-200' : 'sr-only'}>{copied ? 'Link copied' : ''}</p>
      <p className="mt-2 flex flex-wrap gap-x-5 text-sm text-neutral-300">
        {links.map((l) => (
          <a key={l.method} href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => track(l.method, true)} className="py-1.5 underline-offset-2 hover:text-white hover:underline">
            {l.label.replace('Share on ', '')}
          </a>
        ))}
        <a href={squareUrl} download={`earthquake-${id}-square.png`} onClick={() => track('download', true)} className="py-1.5 underline-offset-2 hover:text-white hover:underline">Save image</a>
      </p>
    </section>
  );
}
