import { getMagnitudeColor } from '@/lib/analysis';
import type { CardMap } from '@/lib/card-map';
import { quakePlace } from '@/lib/quake-place';
import type { UnitSystem } from '@/lib/unit-context';
import type { EarthquakeDetail } from '@/lib/usgs-detail';

export const OG_SIZE = { width: 1200, height: 630 };
export const SQUARE_SIZE = { width: 1080, height: 1080 };

const TZ = 'America/Los_Angeles';
const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function Logo({ size = 56 }: { size?: number }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: '#10b981',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <svg width={size * 0.56} height={size * 0.56} viewBox="0 0 24 24" fill="none">
        <path d="M2 12h4l3-9 6 18 3-9h4" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Where the epicenter sits on each card, clear of the text. */
export const EPICENTER = { wide: { x: 880, y: 300 }, square: { x: 540, y: 350 } };

/** The quake on a real street map, named the way people say it. */
export function EarthquakeCard({ quake, map, square = false, units = 'imperial' }: {
  quake: EarthquakeDetail;
  map: CardMap | null;
  square?: boolean;
  units?: UnitSystem;
}) {
  const { width, height } = square ? SQUARE_SIZE : OG_SIZE;
  const color = getMagnitudeColor(quake.magnitude);
  const hasMag = typeof quake.magnitude === 'number' && !isNaN(quake.magnitude);
  const { name, area } = quakePlace(quake, units);
  const headline = truncate(name, 60);
  const { x, y } = EPICENTER[square ? 'square' : 'wide'];
  const pad = square ? 64 : 56;
  const when = quake.time.toLocaleString('en-US', {
    timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    ...(Date.now() - quake.timestamp > 300 * 86_400_000 ? { year: 'numeric' as const } : {}),
  });

  return (
    <div style={{ width, height, display: 'flex', position: 'relative', fontFamily: 'Inter', backgroundColor: '#101211' }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', top: 0, left: 0 }}>
        {map && <path d={map.green} fill="#17231b" />}
        {map && <path d={map.water} fill="#14273a" />}
        {map && <path d={map.streets} fill="none" stroke="#2b2e2d" strokeWidth="2" />}
        {map && <path d={map.roads} fill="none" stroke="#4a4e4c" strokeWidth="4" strokeLinejoin="round" />}
        {map && <path d={map.highways} fill="none" stroke="#777b78" strokeWidth="7" strokeLinejoin="round" />}
        <circle cx={x} cy={y} r="120" fill={color} fillOpacity="0.14" />
        <circle cx={x} cy={y} r="68" fill={color} fillOpacity="0.22" />
        <circle cx={x} cy={y} r="24" fill={color} stroke="#ffffff" strokeWidth="6" />
      </svg>
      <div
        style={{
          position: 'absolute', top: 0, left: 0, width, height, display: 'flex',
          backgroundImage: square
            ? 'linear-gradient(180deg, #0a0a0acc 0%, #0a0a0a00 18%, #0a0a0a00 44%, #0a0a0af2 66%, #0a0a0a 100%)'
            : 'linear-gradient(90deg, #0a0a0a 0%, #0a0a0af2 38%, #0a0a0a00 68%)',
        }}
      />

      <div style={{ position: 'absolute', top: 0, left: 0, width, height, padding: pad, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Logo size={48} />
          <span style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>Bay Tremor</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', maxWidth: square ? width - pad * 2 : 640 }}>
          <span style={{ color, fontSize: square ? 200 : 168, fontWeight: 800, lineHeight: 1, letterSpacing: -8 }}>
            {hasMag ? quake.magnitude.toFixed(1) : '?'}
          </span>
          <span style={{ color: '#fff', fontSize: headline.length > 34 ? 48 : 58, fontWeight: 800, lineHeight: 1.1, letterSpacing: -1, marginTop: 12 }}>
            {headline}
          </span>
          <span style={{ color: '#d4d4d4', fontSize: 28, fontWeight: 500, marginTop: 16 }}>{area ? `${area} · ${when}` : when}</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: square ? 40 : 34, fontSize: 28, fontWeight: 700 }}>
            <span style={{ color: '#fbbf24' }}>{quake.felt ? `${quake.felt.toLocaleString('en-US')} felt it. Did you?` : 'Did you feel it?'}</span>
            <span style={{ color: '#a3a3a3', fontWeight: 500 }}>baytremor.com</span>
          </div>
        </div>
      </div>
      {map && <span style={{ position: 'absolute', right: 20, bottom: 14, color: '#8a8a8a', fontSize: 15, fontWeight: 500 }}>© OpenStreetMap</span>}
    </div>
  );
}

export function SiteCard() {
  const features: Array<[string, string, string]> = [
    ['Real-time', 'USGS data', '#22c55e'],
    ['12 regions', 'Bay Area', '#f59e0b'],
    ['Push alerts', 'For your area', '#3b82f6'],
  ];
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'Inter',
        backgroundColor: '#0a0a0a',
        backgroundImage: 'radial-gradient(circle at 25% 25%, #1a1a2e 0%, transparent 50%), radial-gradient(circle at 75% 75%, #16213e 0%, transparent 50%)',
      }}
    >
      <Logo size={104} />
      <span style={{ color: '#fff', fontSize: 80, fontWeight: 800, letterSpacing: -2, marginTop: 32 }}>Bay Tremor</span>
      <span style={{ color: '#a3a3a3', fontSize: 30, fontWeight: 500, marginTop: 12 }}>Live Bay Area earthquake tracking</span>
      <div style={{ display: 'flex', gap: 28, marginTop: 44 }}>
        {features.map(([title, sub, color]) => (
          <div
            key={title}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              padding: '20px 32px',
              borderRadius: 14,
              background: '#ffffff0d',
              border: '1px solid #ffffff14',
            }}
          >
            <span style={{ color, fontSize: 26, fontWeight: 700 }}>{title}</span>
            <span style={{ color: '#737373', fontSize: 18, fontWeight: 500 }}>{sub}</span>
          </div>
        ))}
      </div>
      <span style={{ position: 'absolute', bottom: 32, color: '#525252', fontSize: 22, fontWeight: 500 }}>baytremor.com</span>
    </div>
  );
}
