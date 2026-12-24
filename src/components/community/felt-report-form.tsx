'use client';

import { useEffect, useId, useState } from 'react';
import { Loader2, LocateFixed } from 'lucide-react';
import { useMyCity } from '@/hooks/use-my-city';
import { AREA_NAMES, FELT_INTENSITIES, NOT_FELT, cityForCoordinates, defaultReportText, intensityInfo, type FeltReport } from '@/lib/felt';
import { getSavedName, postFeltReport, saveName } from '@/lib/felt-client';
import { trackAction } from '@/lib/telemetry';

interface FeltReportFormProps {
  earthquakeId: string;
  /** Skips the strength question when the person already said they didn't feel it. */
  didNotFeel?: boolean;
  source: string;
  onSubmitted: (report: FeltReport) => void;
  onCancel?: () => void;
}

// Specific questions get real answers; "Any comments?" gets silence.
const FELT_PROMPTS = ['What moved or made noise?', 'What were you doing?', 'How long did it last?', 'Jolt or roll?'];
const NOT_FELT_PROMPTS = ['What were you doing?', 'Did anyone near you feel it?'];

const FIELD = 'w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-base sm:text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400';

export function FeltReportForm({ earthquakeId, didNotFeel = false, source, onSubmitted, onCancel }: FeltReportFormProps) {
  const id = useId();
  const { myCity } = useMyCity([]);
  const [intensity, setIntensity] = useState<number | null>(null);
  const [area, setArea] = useState('');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const prompts = didNotFeel ? NOT_FELT_PROMPTS : FELT_PROMPTS;
  const [question, setQuestion] = useState(prompts[0]);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(getSavedName());
    trackAction('felt_report_started', { source });
  }, [source]);

  useEffect(() => {
    if (myCity) setArea((current) => current || myCity.cityName);
  }, [myCity]);

  const level = didNotFeel ? NOT_FELT : intensity;

  const locate = () => {
    if (!navigator.geolocation) {
      setLocationError('Your browser has no location support. Pick your city instead.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const city = cityForCoordinates(coords.latitude, coords.longitude);
        if (city) setArea(city);
        else setLocationError("You're outside the Bay Area cities we cover. You can leave this blank.");
        setLocating(false);
      },
      () => {
        setLocationError("Couldn't get your location. Pick your city instead.");
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!level || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const report = await postFeltReport(
        {
          earthquakeId,
          author: name,
          content: note.trim() || defaultReportText(level),
          location: area || undefined,
          feltIt: level > NOT_FELT,
          intensity: level,
        },
        source,
      );
      if (name.trim()) saveName(name.trim());
      onSubmitted(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't save. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {!didNotFeel && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-white">How strong was it where you were?</legend>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {FELT_INTENSITIES.filter((i) => i.level !== NOT_FELT).map((i) => (
              <label
                key={i.level}
                className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-0.5 py-2 text-center transition-colors focus-within:ring-2 focus-within:ring-white/60 ${
                  intensity === i.level ? 'border-white bg-white/10' : 'border-white/15 hover:border-white/40'
                }`}
              >
                <input type="radio" name={`${id}-intensity`} value={i.level} checked={intensity === i.level} onChange={() => setIntensity(i.level)} className="sr-only" />
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: i.color }} aria-hidden="true" />
                <span className="text-xs font-medium leading-tight text-white sm:text-sm">{i.label}</span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-sm text-neutral-300" aria-live="polite">{intensityInfo(intensity)?.description ?? 'Pick the closest match.'}</p>
        </fieldset>
      )}

      {level && (
        <>
          <div>
            <label htmlFor={`${id}-note`} className="mb-2 block text-base font-semibold text-white">{question}</label>
            <textarea
              id={`${id}-note`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="In your own words. One line is plenty."
              className={`${FIELD} resize-y`}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-neutral-400">Or answer:</span>
              {prompts.filter((p) => p !== question).map((p) => (
                <button key={p} type="button" onClick={() => setQuestion(p)} className="min-h-9 rounded-full border border-white/15 px-3 text-xs text-neutral-200 hover:border-white/40">{p}</button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
            <div>
              <label htmlFor={`${id}-area`} className="mb-2 block text-sm font-medium text-white">City <span className="font-normal text-neutral-400">Puts you on the map</span></label>
              <div className="flex gap-2">
                <select id={`${id}-area`} value={area} onChange={(e) => setArea(e.target.value)} className={FIELD}>
                  <option value="">Choose a city</option>
                  {AREA_NAMES.map((city) => <option key={city} value={city}>{city}</option>)}
                </select>
                <button type="button" onClick={locate} disabled={locating} aria-label="Find my city" title="Find my city" className="flex w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 text-neutral-200 hover:border-white/40 disabled:opacity-60">
                  {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor={`${id}-name`} className="mb-2 block text-sm font-medium text-white">Name <span className="font-normal text-neutral-400">Optional</span></label>
              <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={50} placeholder="Anonymous" autoComplete="nickname" className={FIELD} />
            </div>
          </div>
          <p className="text-xs text-neutral-400" aria-live="polite">{locationError ?? 'Only the city name is shared, never your exact location.'}</p>
        </>
      )}

      {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!level || submitting}
          className={`flex min-h-11 items-center gap-2 rounded-lg px-5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
            note.trim() || !level ? 'bg-amber-400 text-black hover:bg-amber-300' : 'border border-white/25 text-white hover:border-white/60'
          }`}
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitting ? 'Sending' : note.trim() || !level ? 'Share report' : 'Send without a comment'}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="min-h-11 px-2 text-sm text-neutral-300 hover:text-white">Cancel</button>}
      </div>
    </form>
  );
}
