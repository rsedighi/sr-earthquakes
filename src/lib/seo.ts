// Comprehensive SEO utilities and structured data generators
import { REGIONS, BAY_AREA_LANDMARKS } from './regions';

const baseUrl = import.meta.env.PUBLIC_BASE_URL || 'https://baytremor.com';

// WebSite Schema - helps Google understand your site
export function generateWebsiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'Bay Tremor',
    alternateName: ['Bay Area Earthquake Tracker', 'BayTremor', 'SF Earthquake Monitor'],
    url: baseUrl,
    description: 'Real-time earthquake tracking and seismic monitoring for the San Francisco Bay Area. Live USGS data, swarm detection, and regional analysis.',
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${baseUrl}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Bay Tremor',
      url: baseUrl,
    },
  };
}

export const MAKER = {
  name: 'Ramin Sedighi',
  linkedin: 'https://linkedin.com/in/rsedighi',
  x: 'https://x.com/ramin_sed',
};

// Organization Schema
export function generateOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Bay Tremor',
    url: baseUrl,
    logo: `${baseUrl}/android-chrome-512x512.png`,
    description: 'Bay Area earthquake monitoring and seismic activity tracking service.',
    sameAs: [
      'https://x.com/baytremor',
    ],
    founder: { '@type': 'Person', name: MAKER.name, url: `${baseUrl}/about#who`, sameAs: [MAKER.linkedin, MAKER.x] },
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      availableLanguage: 'English',
    },
    areaServed: {
      '@type': 'GeoCircle',
      geoMidpoint: {
        '@type': 'GeoCoordinates',
        latitude: 37.75,
        longitude: -122.25,
      },
      geoRadius: '150000', // 150km radius covering Bay Area
    },
  };
}

// BreadcrumbList Schema
export function generateBreadcrumbSchema(items: Array<{ name: string; url: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

// Earthquake Event Schema (for individual earthquake pages)
export function generateEarthquakeEventSchema(earthquake: {
  id: string;
  magnitude: number;
  place: string;
  timestamp: number;
  latitude: number;
  longitude: number;
  depth: number;
  felt?: number | null;
}) {
  const date = new Date(earthquake.timestamp);
  
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    '@id': `${baseUrl}/earthquake/${earthquake.id}`,
    name: `M${earthquake.magnitude.toFixed(1)} Earthquake - ${earthquake.place}`,
    description: `A magnitude ${earthquake.magnitude.toFixed(1)} earthquake occurred ${earthquake.place} at a depth of ${earthquake.depth.toFixed(1)} km.`,
    startDate: date.toISOString(),
    endDate: date.toISOString(),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: earthquake.place,
      geo: {
        '@type': 'GeoCoordinates',
        latitude: earthquake.latitude,
        longitude: earthquake.longitude,
        elevation: -earthquake.depth * 1000, // Convert km to meters, negative for depth
      },
      address: {
        '@type': 'PostalAddress',
        addressRegion: 'California',
        addressCountry: 'US',
      },
    },
    organizer: {
      '@type': 'Organization',
      name: 'USGS',
      url: 'https://earthquake.usgs.gov',
    },
    about: {
      '@type': 'Thing',
      name: 'Earthquake',
      description: 'Seismic event',
    },
  };
}

// Article Schema for earthquake detail pages (helps with rich snippets)
export function generateEarthquakeArticleSchema(earthquake: {
  id: string;
  magnitude: number;
  place: string;
  timestamp: number;
  depth: number;
  region: string;
  felt?: number | null;
  latitude?: number;
  longitude?: number;
}) {
  const date = new Date(earthquake.timestamp);
  const regionInfo = REGIONS.find(r => r.id === earthquake.region);
  const location = earthquake.place.split(',')[0] || regionInfo?.name || 'Bay Area';
  
  // Generate breaking headline based on magnitude
  let headline: string;
  if (earthquake.magnitude >= 5.0) {
    headline = `BREAKING: M${earthquake.magnitude.toFixed(1)} Earthquake Shakes ${location}, California`;
  } else if (earthquake.magnitude >= 4.0) {
    headline = `M${earthquake.magnitude.toFixed(1)} Earthquake Strikes ${location}, California - Felt Across Bay Area`;
  } else if (earthquake.magnitude >= 3.0) {
    headline = `M${earthquake.magnitude.toFixed(1)} Earthquake Recorded Near ${location} - Did You Feel It?`;
  } else {
    headline = `M${earthquake.magnitude.toFixed(1)} Earthquake ${earthquake.place}`;
  }
  
  // Generate rich description
  const feltText = earthquake.felt ? ` Felt by ${earthquake.felt} ${earthquake.felt === 1 ? 'person' : 'people'}.` : '';
  const description = `A magnitude ${earthquake.magnitude.toFixed(1)} earthquake was recorded ${earthquake.place} at ${earthquake.depth.toFixed(1)}km depth on ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}.${feltText} View seismic data, location map, and community reports.`;
  
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    '@id': `${baseUrl}/earthquake/${earthquake.id}#article`,
    headline,
    alternativeHeadline: `M${earthquake.magnitude.toFixed(1)} Earthquake ${earthquake.place}`,
    description,
    articleBody: `A ${earthquake.magnitude >= 3.0 ? 'notable' : 'minor'} magnitude ${earthquake.magnitude.toFixed(1)} earthquake occurred ${earthquake.place} at a depth of ${earthquake.depth.toFixed(1)} kilometers. The earthquake was recorded by the USGS seismic network.${feltText}${regionInfo ? ` This event occurred in the ${regionInfo.name} region along the ${regionInfo.faultLine}.` : ''}`,
    image: {
      '@type': 'ImageObject',
      url: `${baseUrl}/earthquake/${earthquake.id}/opengraph-image`,
      width: 1200,
      height: 630,
    },
    datePublished: date.toISOString(),
    dateModified: new Date().toISOString(),
    author: {
      '@type': 'Organization',
      name: 'Bay Tremor',
      url: baseUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${baseUrl}/android-chrome-512x512.png`,
      },
    },
    publisher: {
      '@type': 'Organization',
      name: 'Bay Tremor',
      url: baseUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${baseUrl}/android-chrome-512x512.png`,
        width: 512,
        height: 512,
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${baseUrl}/earthquake/${earthquake.id}`,
    },
    isAccessibleForFree: true,
    inLanguage: 'en-US',
    copyrightYear: new Date().getFullYear(),
    copyrightHolder: {
      '@type': 'Organization',
      name: 'Bay Tremor',
    },
    // Speakable specification for Google Assistant
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['.earthquake-headline', '.earthquake-summary', 'h1'],
    },
    // Geographic targeting
    contentLocation: earthquake.latitude && earthquake.longitude ? {
      '@type': 'Place',
      name: earthquake.place,
      geo: {
        '@type': 'GeoCoordinates',
        latitude: earthquake.latitude,
        longitude: earthquake.longitude,
      },
      address: {
        '@type': 'PostalAddress',
        addressRegion: 'California',
        addressCountry: 'US',
      },
    } : undefined,
    // Keywords for discoverability
    keywords: [
      'earthquake',
      'earthquake today',
      'bay area earthquake',
      earthquake.place,
      location,
      regionInfo?.name || '',
      regionInfo?.county ? `${regionInfo.county} County earthquake` : '',
      regionInfo?.faultLine || '',
      'California earthquake',
      'seismic activity',
      `magnitude ${earthquake.magnitude.toFixed(1)}`,
      'USGS earthquake',
      'did you feel it',
    ].filter(Boolean).join(', '),
    // Article section for categorization
    articleSection: 'Earthquake News',
    // Word count estimate
    wordCount: 150,
  };
}

// Generate breaking news headline for social sharing
export function generateEarthquakeHeadline(magnitude: number, place: string): string {
  const location = place.split(',')[0] || 'Bay Area';
  
  if (magnitude >= 5.0) {
    return `🚨 BREAKING: M${magnitude.toFixed(1)} Earthquake Shakes ${location}`;
  } else if (magnitude >= 4.0) {
    return `⚠️ M${magnitude.toFixed(1)} Earthquake Strikes Near ${location}`;
  } else if (magnitude >= 3.0) {
    return `M${magnitude.toFixed(1)} Earthquake Near ${location} - Did You Feel It?`;
  } else if (magnitude >= 2.5) {
    return `Minor M${magnitude.toFixed(1)} Earthquake Detected Near ${location}`;
  }
  return `M${magnitude.toFixed(1)} Earthquake Near ${location}`;
}

// LocalBusiness Schema for regional pages
export function generateRegionSchema(regionId: string) {
  const region = REGIONS.find(r => r.id === regionId);
  if (!region) return null;
  
  const centerLat = (region.bounds.minLat + region.bounds.maxLat) / 2;
  const centerLon = (region.bounds.minLon + region.bounds.maxLon) / 2;
  
  return {
    '@context': 'https://schema.org',
    '@type': 'Place',
    name: region.name,
    description: `${region.description}. Earthquake monitoring for ${region.county} County along the ${region.faultLine}.`,
    geo: {
      '@type': 'GeoCoordinates',
      latitude: centerLat,
      longitude: centerLon,
    },
    address: {
      '@type': 'PostalAddress',
      addressRegion: 'California',
      addressCountry: 'US',
      postalCode: region.areaCode,
    },
    containedInPlace: {
      '@type': 'AdministrativeArea',
      name: 'San Francisco Bay Area',
      address: {
        '@type': 'PostalAddress',
        addressRegion: 'California',
        addressCountry: 'US',
      },
    },
  };
}

// FAQ Schema for FAQ pages
export function generateFAQSchema() {
  const faqs = [
    {
      question: 'How often do earthquakes occur in the San Francisco Bay Area?',
      answer: 'The Bay Area experiences hundreds of small earthquakes every year. Most are too small to feel, but the region is one of the most seismically active in the United States due to the San Andreas, Hayward, and Calaveras fault systems.',
    },
    {
      question: 'What is an earthquake swarm?',
      answer: 'An earthquake swarm is a sequence of many small earthquakes occurring in the same area over a relatively short period of time without a clear mainshock. Swarms can last from days to months and are common in the Bay Area, particularly in the San Ramon and South Bay regions.',
    },
    {
      question: 'Is the Bay Area due for a major earthquake?',
      answer: 'Scientists estimate there is a 72% probability that the Bay Area will experience a magnitude 6.7 or greater earthquake within the next 30 years. The Hayward Fault is considered particularly hazardous due to its proximity to dense urban areas.',
    },
    {
      question: 'What is the difference between magnitude and intensity?',
      answer: 'Magnitude measures the energy released by an earthquake at its source using instruments. Intensity measures the effects and shaking felt at a specific location. A single earthquake has one magnitude but can have many different intensities depending on distance from the epicenter.',
    },
    {
      question: 'Where does Bay Tremor get its earthquake data?',
      answer: 'Bay Tremor uses real-time data from the United States Geological Survey (USGS) earthquake monitoring network. The USGS operates a comprehensive network of seismometers throughout California and provides authoritative earthquake information.',
    },
    {
      question: 'How quickly are earthquakes detected and reported?',
      answer: 'Modern seismic networks can detect earthquakes within seconds of occurrence. Preliminary information is typically available within 2-5 minutes, with refined data following within 15-30 minutes as more seismic stations report data.',
    },
    {
      question: 'What causes earthquakes in the Bay Area?',
      answer: 'Bay Area earthquakes are caused by the movement of the Pacific Plate past the North American Plate along the San Andreas Fault system. This movement creates stress that builds up and is released as earthquakes along various faults in the region.',
    },
    {
      question: 'What does earthquake depth mean?',
      answer: 'Earthquake depth is the distance from the Earth\'s surface to the point where the earthquake rupture starts (hypocenter). Shallow earthquakes (less than 20km) typically cause more surface shaking, while deeper earthquakes may be felt over a wider area but with less intensity.',
    },
  ];
  
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}

// GeoShape Schema for regional coverage
export function generateGeoShapeSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'GeoShape',
    box: '36.5,-123.5 39.0,-121.0', // Northern California bounding box
    description: 'San Francisco Bay Area seismic monitoring coverage area',
  };
}

// Service Schema - describes the earthquake monitoring service (helps Google understand what you offer)
export function generateServiceSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: 'Bay Area Earthquake Tracker',
    alternateName: 'Bay Tremor Earthquake Monitoring',
    description: 'Real-time earthquake tracking and seismic activity monitoring for the San Francisco Bay Area. Live USGS data updated every minute with interactive maps and swarm detection.',
    provider: {
      '@type': 'Organization',
      name: 'Bay Tremor',
      url: baseUrl,
    },
    serviceType: 'Earthquake Monitoring',
    areaServed: {
      '@type': 'State',
      name: 'California',
      containedInPlace: {
        '@type': 'Country',
        name: 'United States',
      },
    },
    audience: {
      '@type': 'Audience',
      audienceType: 'Bay Area Residents',
    },
    availableChannel: {
      '@type': 'ServiceChannel',
      serviceUrl: baseUrl,
      serviceType: 'Web Application',
    },
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };
}

// Generate all homepage schemas combined
export function generateHomepageSchemas() {
  return [
    generateWebsiteSchema(),
    generateOrganizationSchema(),
    generateServiceSchema(),
    generateGeoShapeSchema(),
  ];
}

// City-specific SEO data
export function getCityData(citySlug: string) {
  const cityName = citySlug.replace(/-/g, ' ');
  const city = BAY_AREA_LANDMARKS.find(
    l => l.name.toLowerCase() === cityName.toLowerCase() && l.type === 'city'
  );
  
  if (!city) return null;
  
  // Find which region this city belongs to
  const region = REGIONS.find(r => {
    const { minLat, maxLat, minLon, maxLon } = r.bounds;
    return city.lat >= minLat && city.lat <= maxLat && 
           city.lon >= minLon && city.lon <= maxLon;
  });
  
  return {
    city,
    region,
    seoTitle: `${city.name} Earthquakes - Live Seismic Activity | Bay Tremor`,
    seoDescription: `Track earthquakes near ${city.name}, ${city.county} County, California. Real-time seismic monitoring, historical data, and earthquake alerts for ${city.name} residents.`,
    keywords: [
      `${city.name} earthquakes`,
      `${city.name} seismic activity`,
      `${city.county} County earthquakes`,
      `earthquakes near ${city.name}`,
      `${city.name} earthquake history`,
      `${city.name} California earthquakes`,
      region?.faultLine || '',
      'Bay Area earthquakes',
    ].filter(Boolean),
  };
}

// City-specific Place schema for local SEO
export function generateCityPlaceSchema(cityData: {
  name: string;
  county: string;
  lat: number;
  lon: number;
}, faultLine?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'City',
    name: cityData.name,
    url: `${baseUrl}/${cityData.name.toLowerCase().replace(/\s+/g, '-')}-earthquake-today`,
    geo: {
      '@type': 'GeoCoordinates',
      latitude: cityData.lat,
      longitude: cityData.lon,
    },
    containedInPlace: [
      {
        '@type': 'AdministrativeArea',
        name: `${cityData.county} County`,
      },
      {
        '@type': 'AdministrativeArea',
        name: 'San Francisco Bay Area',
      },
      {
        '@type': 'State',
        name: 'California',
      },
    ],
    description: faultLine 
      ? `${cityData.name} is located in ${cityData.county} County, California, near the ${faultLine}. Monitor earthquake activity in real-time.`
      : `${cityData.name} is located in ${cityData.county} County in the San Francisco Bay Area. Monitor earthquake activity in real-time.`,
  };
}

// Region-specific SEO data
export function getRegionSEOData(regionId: string) {
  const region = REGIONS.find(r => r.id === regionId);
  if (!region) return null;
  
  const cities = BAY_AREA_LANDMARKS
    .filter(l => l.type === 'city')
    .filter(city => {
      const { minLat, maxLat, minLon, maxLon } = region.bounds;
      return city.lat >= minLat && city.lat <= maxLat && 
             city.lon >= minLon && city.lon <= maxLon;
    })
    .map(c => c.name);
  
  return {
    region,
    cities,
    seoTitle: `${region.name} Earthquakes - Live Tracking | Bay Tremor`,
    seoDescription: `Real-time earthquake monitoring for ${region.name}. Track seismic activity along the ${region.faultLine} in ${region.county} County. Historical data, swarm detection, and alerts.`,
    keywords: [
      `${region.name} earthquakes`,
      `${region.county} County earthquakes`,
      `${region.faultLine} earthquakes`,
      `${region.areaCode} area earthquakes`,
      ...cities.map(c => `${c} earthquakes`),
      'Bay Area seismic activity',
      'California earthquakes',
      'earthquake swarm',
      'earthquake tracker',
    ],
  };
}

// City-specific FAQ data generation
export interface CityFAQ {
  question: string;
  answer: string;
}

export function generateCityFAQs(cityName: string, county: string, faultLine?: string): CityFAQ[] {
  const faqs: CityFAQ[] = [
    {
      question: `Is ${cityName} at risk for earthquakes?`,
      answer: `Yes, ${cityName} is located in ${county} County within the seismically active San Francisco Bay Area. The region sits near several major fault systems${faultLine ? `, including the ${faultLine}` : ''}. Scientists estimate a 72% probability of a magnitude 6.7 or greater earthquake in the Bay Area within the next 30 years.`,
    },
    {
      question: `What should I do if I feel an earthquake in ${cityName}?`,
      answer: `If you feel shaking in ${cityName}, remember "Drop, Cover, and Hold On." Drop to your hands and knees, take cover under a sturdy desk or table, and hold on until the shaking stops. Stay away from windows, exterior walls, and anything that could fall. If you're outdoors, move away from buildings, power lines, and trees.`,
    },
    {
      question: `How do I report feeling an earthquake in ${cityName}?`,
      answer: `You can report feeling an earthquake in ${cityName} using Bay Tremor's "Did You Feel It?" feature or through the USGS website. Your reports help scientists understand earthquake intensity distribution and improve hazard assessments for ${county} County.`,
    },
    {
      question: `What is the nearest fault line to ${cityName}?`,
      answer: faultLine 
        ? `The nearest major fault to ${cityName} is the ${faultLine}. This fault is part of the San Andreas Fault system and is capable of producing significant earthquakes. Residents should maintain emergency supplies and have an earthquake preparedness plan.`
        : `${cityName} is located in the San Francisco Bay Area, which is traversed by several major faults including the San Andreas, Hayward, and Calaveras faults. All Bay Area residents should maintain earthquake preparedness.`,
    },
    {
      question: `How often do earthquakes occur near ${cityName}?`,
      answer: `The Bay Area, including areas near ${cityName}, experiences hundreds of small earthquakes each year. Most are too small to feel (below magnitude 2.0), but noticeable earthquakes occur regularly. Larger earthquakes (magnitude 4.0+) that are widely felt happen several times per year across the Bay Area.`,
    },
    {
      question: `What earthquake supplies should ${cityName} residents have?`,
      answer: `${cityName} residents should prepare an earthquake kit containing: 3-7 days of water (1 gallon per person per day), non-perishable food, flashlight, batteries, first aid kit, medications, important documents, cash, and a battery-powered radio. Also secure heavy furniture to walls and know how to shut off gas and electricity.`,
    },
  ];

  // Add fault-specific questions based on the nearest fault
  if (faultLine?.toLowerCase().includes('hayward')) {
    faqs.push({
      question: `Why is the Hayward Fault dangerous for ${cityName}?`,
      answer: `The Hayward Fault runs through densely populated East Bay cities and is considered one of the most dangerous faults in the U.S. Scientists call it "ticking time bomb" - it last ruptured in 1868 (magnitude 6.8) and has an average recurrence interval of about 140 years. ${cityName}'s proximity to this fault means strong shaking is likely in a major event.`,
    });
  } else if (faultLine?.toLowerCase().includes('san andreas')) {
    faqs.push({
      question: `How would a San Andreas earthquake affect ${cityName}?`,
      answer: `A major San Andreas Fault earthquake would cause significant shaking in ${cityName}. While the fault runs mostly through the Peninsula and South Bay, a magnitude 7.0+ event would be felt strongly throughout ${county} County. The 1906 San Francisco earthquake (M7.9) caused widespread damage across the entire Bay Area.`,
    });
  } else if (faultLine?.toLowerCase().includes('calaveras')) {
    faqs.push({
      question: `What are earthquake swarms near ${cityName}?`,
      answer: `The Calaveras Fault is known for producing earthquake swarms - sequences of many small earthquakes over days or weeks. If ${cityName} is near this fault, you may experience periods of elevated seismic activity. While these swarms rarely produce damaging earthquakes, they're reminders to stay prepared.`,
    });
  }

  return faqs;
}

// Generate FAQPage schema for cities
export function generateCityFAQSchema(cityName: string, county: string, faultLine?: string) {
  const faqs = generateCityFAQs(cityName, county, faultLine);
  
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(faq => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}




