import type { 
  Earthquake, 
  SwarmEvent, 
  SwarmEpisode,
  DailyActivityCluster,
  TimeSeriesPoint, 
  MagnitudeBucket,
  RegionStats 
} from './types';
import { REGIONS } from './regions';

// Constants for swarm detection (legacy - short-term bursts)
const SWARM_TIME_WINDOW_HOURS = 72; // 3 days
const SWARM_MIN_EARTHQUAKES = 5;
const SWARM_DISTANCE_KM = 10;

// Constants for swarm episode detection (elevated activity periods)
const EPISODE_GAP_DAYS = 7; // If 7+ days of low activity, start new episode
const EPISODE_MIN_EARTHQUAKES = 5; // Minimum earthquakes to qualify as an episode
const EPISODE_MIN_DAYS = 1; // Must have activity on at least 1 day
const DAILY_MIN_QUAKES_FOR_ACTIVE = 1; // At least 1 quake to count as active day
const ELEVATED_ACTIVITY_THRESHOLD = 2; // Days with 2+ quakes are "elevated"
const MIN_ELEVATED_DAYS_FOR_EPISODE = 1; // Need at least 1 elevated day to be an episode

// Calculate distance between two points (Haversine formula)
function haversineDistance(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Detect earthquake swarms
export function detectSwarms(earthquakes: Earthquake[]): SwarmEvent[] {
  const swarms: SwarmEvent[] = [];
  const processed = new Set<string>();
  
  // Sort by time
  const sorted = [...earthquakes].sort((a, b) => a.timestamp - b.timestamp);
  
  for (let i = 0; i < sorted.length; i++) {
    if (processed.has(sorted[i].id)) continue;
    
    const seed = sorted[i];
    const cluster: Earthquake[] = [seed];
    processed.add(seed.id);
    
    // Find earthquakes within time and distance window
    for (let j = i + 1; j < sorted.length; j++) {
      const candidate = sorted[j];
      if (processed.has(candidate.id)) continue;
      
      // Check time window
      const hoursDiff = (candidate.timestamp - seed.timestamp) / (1000 * 60 * 60);
      if (hoursDiff > SWARM_TIME_WINDOW_HOURS) break;
      
      // Check distance
      const distance = haversineDistance(
        seed.latitude, seed.longitude,
        candidate.latitude, candidate.longitude
      );
      
      if (distance <= SWARM_DISTANCE_KM) {
        cluster.push(candidate);
        processed.add(candidate.id);
      }
    }
    
    // If cluster meets minimum, record as swarm
    if (cluster.length >= SWARM_MIN_EARTHQUAKES) {
      const centerLat = cluster.reduce((sum, eq) => sum + eq.latitude, 0) / cluster.length;
      const centerLon = cluster.reduce((sum, eq) => sum + eq.longitude, 0) / cluster.length;
      
      swarms.push({
        id: `swarm-${seed.id}`,
        startTime: new Date(Math.min(...cluster.map(eq => eq.timestamp))),
        endTime: new Date(Math.max(...cluster.map(eq => eq.timestamp))),
        earthquakes: cluster.sort((a, b) => a.timestamp - b.timestamp),
        peakMagnitude: Math.max(...cluster.map(eq => eq.magnitude)),
        totalCount: cluster.length,
        region: seed.region,
        centerLat,
        centerLon,
      });
    }
  }
  
  return swarms.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
}

// Helper to get date string in local timezone
function getDateString(date: Date): string {
  return date.toISOString().split('T')[0];
}

// Helper to get start of day
function getStartOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

// Calculate daily activity intensity based on count and magnitudes
function calculateDailyIntensity(
  count: number, 
  peakMag: number
): 'quiet' | 'low' | 'moderate' | 'high' | 'extreme' {
  // Extreme: lots of quakes OR M4+ peak
  if (count >= 20 || peakMag >= 4) return 'extreme';
  // High: significant activity OR M3.5+ peak
  if (count >= 10 || peakMag >= 3.5) return 'high';
  // Moderate: notable activity OR M3+ peak
  if (count >= 5 || peakMag >= 3) return 'moderate';
  // Low: some activity
  if (count >= 2) return 'low';
  // Quiet: minimal activity
  return 'quiet';
}

// Calculate episode intensity based on overall metrics
function calculateEpisodeIntensity(
  totalCount: number,
  peakMag: number,
  activeDays: number,
  durationDays: number
): 'minor' | 'moderate' | 'significant' | 'major' {
  // Major: very high activity sustained over time
  if (totalCount >= 50 || peakMag >= 4.5 || (activeDays >= 10 && totalCount >= 30)) return 'major';
  // Significant: high activity or strong peak
  if (totalCount >= 25 || peakMag >= 4 || (activeDays >= 7 && totalCount >= 15)) return 'significant';
  // Moderate: notable activity
  if (totalCount >= 12 || peakMag >= 3.5 || activeDays >= 5) return 'moderate';
  // Minor: low level activity
  return 'minor';
}

// Detect swarm episodes - periods of elevated seismic activity
// This algorithm identifies "bursts" of activity by:
// 1. Finding days with elevated activity (2+ quakes)
// 2. Grouping nearby elevated days into episodes
// 3. Including surrounding context days
export function detectSwarmEpisodes(earthquakes: Earthquake[]): SwarmEpisode[] {
  if (earthquakes.length === 0) return [];
  
  const episodes: SwarmEpisode[] = [];
  
  // Sort by time
  const sorted = [...earthquakes].sort((a, b) => a.timestamp - b.timestamp);
  
  // Group earthquakes by date
  const byDate = new Map<string, Earthquake[]>();
  for (const eq of sorted) {
    const dateStr = getDateString(eq.time);
    if (!byDate.has(dateStr)) {
      byDate.set(dateStr, []);
    }
    byDate.get(dateStr)!.push(eq);
  }
  
  // Get sorted date keys
  const sortedDates = Array.from(byDate.keys()).sort();
  
  // Find "elevated" days (days with significant activity)
  const elevatedDays = sortedDates.filter(dateStr => {
    const count = byDate.get(dateStr)?.length || 0;
    const peakMag = Math.max(...(byDate.get(dateStr)?.map(eq => eq.magnitude) || [0]));
    // A day is elevated if it has 2+ quakes OR a M3+ event
    return count >= ELEVATED_ACTIVITY_THRESHOLD || peakMag >= 3.0;
  });
  
  if (elevatedDays.length === 0) {
    return episodes;
  }
  
  // Group elevated days into episodes
  // Episodes include elevated days plus surrounding context (up to 3 days before/after)
  let currentEpisodeElevatedDays: string[] = [];
  let lastElevatedDate: Date | null = null;
  
  for (const dateStr of elevatedDays) {
    const currentDate = new Date(dateStr);
    
    if (lastElevatedDate) {
      const daysSinceLastElevated = Math.floor(
        (currentDate.getTime() - lastElevatedDate.getTime()) / (1000 * 60 * 60 * 24)
      );
      
      // If gap between elevated days is too large, finalize current episode
      if (daysSinceLastElevated > EPISODE_GAP_DAYS) {
        if (currentEpisodeElevatedDays.length >= MIN_ELEVATED_DAYS_FOR_EPISODE) {
          const episode = createEpisodeFromElevatedDays(currentEpisodeElevatedDays, byDate, sortedDates);
          if (episode && episode.totalCount >= EPISODE_MIN_EARTHQUAKES) {
            episodes.push(episode);
          }
        }
        currentEpisodeElevatedDays = [];
      }
    }
    
    currentEpisodeElevatedDays.push(dateStr);
    lastElevatedDate = currentDate;
  }
  
  // Don't forget the last episode
  if (currentEpisodeElevatedDays.length >= MIN_ELEVATED_DAYS_FOR_EPISODE) {
    const episode = createEpisodeFromElevatedDays(currentEpisodeElevatedDays, byDate, sortedDates);
    if (episode && episode.totalCount >= EPISODE_MIN_EARTHQUAKES) {
      episodes.push(episode);
    }
  }
  
  return episodes.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
}

// Create episode from elevated days, including context days
function createEpisodeFromElevatedDays(
  elevatedDays: string[],
  byDate: Map<string, Earthquake[]>,
  allDates: string[]
): SwarmEpisode | null {
  if (elevatedDays.length === 0) return null;
  
  // Find the range of the episode with context
  const firstElevated = new Date(elevatedDays[0]);
  const lastElevated = new Date(elevatedDays[elevatedDays.length - 1]);
  
  // Add 2 days context before and after
  const contextDays = 2;
  const startDate = new Date(firstElevated);
  startDate.setDate(startDate.getDate() - contextDays);
  const endDate = new Date(lastElevated);
  endDate.setDate(endDate.getDate() + contextDays);
  
  // Collect all dates and earthquakes in this range
  const episodeDates: string[] = [];
  const episodeQuakes: Earthquake[] = [];
  
  for (const dateStr of allDates) {
    const date = new Date(dateStr);
    if (date >= startDate && date <= endDate) {
      episodeDates.push(dateStr);
      const quakes = byDate.get(dateStr);
      if (quakes) {
        episodeQuakes.push(...quakes);
      }
    }
  }
  
  if (episodeQuakes.length === 0 || episodeDates.length === 0) return null;
  
  return createSwarmEpisode(episodeQuakes, episodeDates);
}

// Create a swarm episode from earthquakes and dates
function createSwarmEpisode(
  earthquakes: Earthquake[],
  dates: string[]
): SwarmEpisode | null {
  if (earthquakes.length === 0 || dates.length === 0) return null;
  
  const sorted = [...earthquakes].sort((a, b) => a.timestamp - b.timestamp);
  const region = sorted[0].region;
  
  // Calculate center
  const centerLat = earthquakes.reduce((sum, eq) => sum + eq.latitude, 0) / earthquakes.length;
  const centerLon = earthquakes.reduce((sum, eq) => sum + eq.longitude, 0) / earthquakes.length;
  
  // Calculate magnitudes
  const magnitudes = earthquakes.map(eq => eq.magnitude);
  const peakMagnitude = Math.max(...magnitudes);
  const avgMagnitude = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
  
  // Build daily breakdown
  const dailyBreakdown: DailyActivityCluster[] = [];
  const byDate = new Map<string, Earthquake[]>();
  
  for (const eq of earthquakes) {
    const dateStr = getDateString(eq.time);
    if (!byDate.has(dateStr)) {
      byDate.set(dateStr, []);
    }
    byDate.get(dateStr)!.push(eq);
  }
  
  // Create daily clusters for each date (including quiet days in between)
  const startDate = new Date(dates[0]);
  const endDate = new Date(dates[dates.length - 1]);
  const durationDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  
  // Fill in all days (including quiet days)
  for (let d = 0; d < durationDays; d++) {
    const currentDate = new Date(startDate);
    currentDate.setDate(startDate.getDate() + d);
    const dateStr = getDateString(currentDate);
    
    const dayQuakes = byDate.get(dateStr) || [];
    const dayMags = dayQuakes.map(eq => eq.magnitude);
    const dayPeakMag = dayMags.length > 0 ? Math.max(...dayMags) : 0;
    const dayAvgMag = dayMags.length > 0 ? dayMags.reduce((a, b) => a + b, 0) / dayMags.length : 0;
    
    dailyBreakdown.push({
      date: currentDate,
      dateString: dateStr,
      earthquakes: dayQuakes.sort((a, b) => a.timestamp - b.timestamp),
      count: dayQuakes.length,
      peakMagnitude: dayPeakMag,
      avgMagnitude: dayAvgMag,
      intensity: calculateDailyIntensity(dayQuakes.length, dayPeakMag),
    });
  }
  
  // Find peak day
  const peakDay = dailyBreakdown.reduce((max, day) => 
    day.count > max.count ? day : max,
    dailyBreakdown[0]
  );
  
  // Count active days
  const activeDays = dailyBreakdown.filter(d => d.count >= DAILY_MIN_QUAKES_FOR_ACTIVE).length;
  
  // Calculate episode intensity
  const intensity = calculateEpisodeIntensity(
    earthquakes.length,
    peakMagnitude,
    activeDays,
    durationDays
  );
  
  return {
    id: `episode-${sorted[0].id}-${sorted[sorted.length - 1].id}`,
    startTime: sorted[0].time,
    endTime: sorted[sorted.length - 1].time,
    earthquakes: sorted,
    dailyBreakdown,
    totalCount: earthquakes.length,
    peakMagnitude,
    avgMagnitude,
    region,
    centerLat,
    centerLon,
    durationDays,
    activeDays,
    peakDay: peakDay.count > 0 ? peakDay : null,
    intensity,
  };
}

// Generate time series data
export function generateTimeSeries(
  earthquakes: Earthquake[],
  intervalDays: number = 30
): TimeSeriesPoint[] {
  if (earthquakes.length === 0) return [];
  
  const sorted = [...earthquakes].sort((a, b) => a.timestamp - b.timestamp);
  const start = sorted[0].timestamp;
  const end = sorted[sorted.length - 1].timestamp;
  
  const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
  const points: TimeSeriesPoint[] = [];
  
  let currentStart = start;
  
  while (currentStart <= end) {
    const currentEnd = currentStart + intervalMs;
    const inRange = sorted.filter(
      eq => eq.timestamp >= currentStart && eq.timestamp < currentEnd
    );
    
    const magnitudes = inRange.map(eq => eq.magnitude);
    
    points.push({
      date: new Date(currentStart),
      timestamp: currentStart,
      count: inRange.length,
      maxMagnitude: magnitudes.length > 0 ? Math.max(...magnitudes) : 0,
      avgMagnitude: magnitudes.length > 0 
        ? magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length 
        : 0,
      cumulativeEnergy: inRange.reduce((sum, eq) => 
        sum + Math.pow(10, 1.5 * eq.magnitude), 0
      ),
    });
    
    currentStart = currentEnd;
  }
  
  return points;
}

// Generate magnitude distribution
export function getMagnitudeDistribution(earthquakes: Earthquake[]): MagnitudeBucket[] {
  const buckets: MagnitudeBucket[] = [
    { range: '0-1', min: 0, max: 1, count: 0, percentage: 0 },
    { range: '1-2', min: 1, max: 2, count: 0, percentage: 0 },
    { range: '2-3', min: 2, max: 3, count: 0, percentage: 0 },
    { range: '3-4', min: 3, max: 4, count: 0, percentage: 0 },
    { range: '4-5', min: 4, max: 5, count: 0, percentage: 0 },
    { range: '5+', min: 5, max: 10, count: 0, percentage: 0 },
  ];
  
  for (const eq of earthquakes) {
    for (const bucket of buckets) {
      if (eq.magnitude >= bucket.min && eq.magnitude < bucket.max) {
        bucket.count++;
        break;
      }
      // Handle 5+ case
      if (bucket.range === '5+' && eq.magnitude >= 5) {
        bucket.count++;
        break;
      }
    }
  }
  
  const total = earthquakes.length;
  for (const bucket of buckets) {
    bucket.percentage = total > 0 ? (bucket.count / total) * 100 : 0;
  }
  
  return buckets;
}

// Get statistics for each region
export function getRegionStats(earthquakes: Earthquake[]): RegionStats[] {
  const stats: RegionStats[] = [];
  
  for (const region of REGIONS) {
    const regionEqs = earthquakes.filter(eq => eq.region === region.id);
    
    if (regionEqs.length === 0) {
      stats.push({
        regionId: region.id,
        totalCount: 0,
        avgMagnitude: 0,
        maxMagnitude: 0,
        avgDepth: 0,
        swarmCount: 0,
        earthquakesPerYear: 0,
        lastActivity: new Date(0),
      });
      continue;
    }
    
    const magnitudes = regionEqs.map(eq => eq.magnitude);
    const depths = regionEqs.map(eq => eq.depth);
    const times = regionEqs.map(eq => eq.timestamp);
    
    const minTime = Math.min(...times);
    const maxTime = Math.max(...times);
    const yearSpan = (maxTime - minTime) / (1000 * 60 * 60 * 24 * 365) || 1;
    
    const swarms = detectSwarms(regionEqs);
    
    stats.push({
      regionId: region.id,
      totalCount: regionEqs.length,
      avgMagnitude: magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length,
      maxMagnitude: Math.max(...magnitudes),
      avgDepth: depths.reduce((a, b) => a + b, 0) / depths.length,
      swarmCount: swarms.length,
      earthquakesPerYear: regionEqs.length / yearSpan,
      lastActivity: new Date(maxTime),
    });
  }
  
  return stats;
}

// Find the biggest earthquake
export function findBiggestEarthquake(earthquakes: Earthquake[]): Earthquake | null {
  if (earthquakes.length === 0) return null;
  return earthquakes.reduce((max, eq) => 
    eq.magnitude > max.magnitude ? eq : max
  );
}

// Get recent activity (last N days)
export function getRecentActivity(
  earthquakes: Earthquake[],
  days: number = 7
): Earthquake[] {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return earthquakes.filter(eq => eq.timestamp >= cutoff)
    .sort((a, b) => b.timestamp - a.timestamp);
}

// Get magnitude color for visual representation
// Using distinct colors for better visibility: red (critical) -> orange (high) -> yellow (moderate) -> green (minor)
export function getMagnitudeColor(magnitude: number | null | undefined): string {
  if (magnitude == null || isNaN(magnitude)) return '#6b7280';
  if (magnitude >= 5) return '#ef4444'; // red-500 - critical/major
  if (magnitude >= 4) return '#f97316'; // orange-500 - strong
  if (magnitude >= 3) return '#eab308'; // yellow-500 - moderate
  if (magnitude >= 2) return '#22c55e'; // green-500 - minor
  if (magnitude >= 1) return '#10b981'; // emerald-500 - micro
  return '#6b7280'; // gray-500 - trace
}

// Get magnitude severity label
export function getMagnitudeLabel(magnitude: number | null | undefined): string {
  if (magnitude == null || isNaN(magnitude)) return 'Unknown';
  if (magnitude >= 7) return 'Major';
  if (magnitude >= 6) return 'Strong';
  if (magnitude >= 5) return 'Moderate';
  if (magnitude >= 4) return 'Light';
  if (magnitude >= 3) return 'Minor';
  if (magnitude >= 2) return 'Micro';
  return 'Trace';
}

// Calculate if felt
export function wasLikelyFelt(magnitude: number | null | undefined, depth: number | null | undefined): boolean {
  if (magnitude == null || isNaN(magnitude)) return false;
  const d = depth != null && !isNaN(depth) ? depth : 10;
  // Generally earthquakes M2.5+ can be felt, but depth matters
  // Shallow quakes are more likely to be felt
  const depthFactor = d < 10 ? 0.3 : d < 20 ? 0.5 : 0.8;
  return magnitude >= 2.5 - depthFactor;
}

export function getActiveEarthquakeExpiry(earthquake: Earthquake): number | null {
  const hour = 60 * 60 * 1000;
  if (earthquake.magnitude >= 4) return earthquake.timestamp + 6 * hour;
  if (earthquake.magnitude >= 3) return earthquake.timestamp + 2 * hour;
  if (earthquake.magnitude >= 2.5 && earthquake.felt) return earthquake.timestamp + hour;
  return null;
}

/** Strong enough for the full Drop, Cover, and Hold On panel. Smaller felt quakes get one quiet line. */
export function needsSafetyPanel(earthquake: Earthquake): boolean {
  return earthquake.magnitude >= 4;
}

/** The latest active quake, except that a small aftershock never replaces a strong quake's safety panel. */
export function findActiveEarthquake(earthquakes: Earthquake[], now = Date.now()): Earthquake | null {
  const active = earthquakes
    .filter(earthquake => {
      const expiresAt = getActiveEarthquakeExpiry(earthquake);
      return earthquake.timestamp <= now && expiresAt !== null && expiresAt >= now;
    })
    .sort((a, b) => b.timestamp - a.timestamp);
  return active.find(needsSafetyPanel) ?? active[0] ?? null;
}

