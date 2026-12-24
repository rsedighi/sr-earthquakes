// Core earthquake data types
export interface Earthquake {
  id: string;
  magnitude: number;
  place: string;
  time: Date;
  timestamp: number;
  latitude: number;
  longitude: number;
  depth: number;
  /** Everyone who felt it: USGS reports, plus Bay Tremor's once `combineFelt` has run. */
  felt: number | null;
  /** The Bay Tremor part of `felt`. APIs send it beside the raw USGS count. */
  feltHere?: number;
  /** Closest well-known place, set on the server (`findLandmark`). Shown through `quakePlace`. */
  landmark?: string | null;
  significance: number;
  url: string;
  region: string;
}

export type FeedState = 'loading' | 'live' | 'delayed' | 'unavailable';

export interface EarthquakeFeedSnapshot {
  earthquakes: Earthquake[];
  generatedAt: number | null;
  state: Exclude<FeedState, 'loading'>;
}

export interface Region {
  id: string;
  name: string;
  description: string;
  bounds: {
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  };
  color: string;
  faultLine: string;
  areaCode: string;
  county: string;
}

export interface SwarmEvent {
  id: string;
  startTime: Date;
  endTime: Date;
  earthquakes: Earthquake[];
  peakMagnitude: number;
  totalCount: number;
  region: string;
  centerLat: number;
  centerLon: number;
}

// Daily activity breakdown within a swarm episode
export interface DailyActivityCluster {
  date: Date;
  dateString: string; // e.g., "2024-12-08"
  earthquakes: Earthquake[];
  count: number;
  peakMagnitude: number;
  avgMagnitude: number;
  intensity: 'quiet' | 'low' | 'moderate' | 'high' | 'extreme';
}

// A swarm episode spans multiple weeks with daily breakdown
export interface SwarmEpisode {
  id: string;
  startTime: Date;
  endTime: Date;
  earthquakes: Earthquake[];
  dailyBreakdown: DailyActivityCluster[];
  totalCount: number;
  peakMagnitude: number;
  avgMagnitude: number;
  region: string;
  centerLat: number;
  centerLon: number;
  durationDays: number;
  activeDays: number; // days with at least some activity
  peakDay: DailyActivityCluster | null; // the busiest day
  intensity: 'minor' | 'moderate' | 'significant' | 'major';
}

export interface TimeSeriesPoint {
  date: Date;
  timestamp: number;
  count: number;
  maxMagnitude: number;
  avgMagnitude: number;
  cumulativeEnergy: number;
}

export interface MagnitudeBucket {
  range: string;
  min: number;
  max: number;
  count: number;
  percentage: number;
}

export interface RegionStats {
  regionId: string;
  totalCount: number;
  avgMagnitude: number;
  maxMagnitude: number;
  avgDepth: number;
  swarmCount: number;
  earthquakesPerYear: number;
  lastActivity: Date;
}

// USGS API types
export interface USGSFeature {
  id: string;
  properties: {
    mag: number | null;
    place: string;
    time: number;
    url: string;
    felt: number | null;
    sig: number;
  };
  geometry: {
    coordinates: [number, number, number];
  };
}

export interface USGSResponse {
  type: string;
  metadata: {
    generated: number;
    url: string;
    title: string;
    status: number;
    api: string;
    count: number;
  };
  features: USGSFeature[];
}

