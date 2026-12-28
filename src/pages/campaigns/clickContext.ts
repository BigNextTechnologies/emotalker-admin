// Labels for where a campaign click came from, its device and location.

export const SOURCE_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  x: 'X (Twitter)',
  linkedin: 'LinkedIn',
  snapchat: 'Snapchat',
  youtube: 'YouTube',
  google: 'Google',
  email: 'Email',
  other_app: 'Other app',
  other_website: 'Other website',
  direct: 'Direct / QR / unknown app',
};

export const DEVICE_LABELS: Record<string, string> = {
  android: 'Android',
  ios: 'iPhone / iPad',
  desktop: 'Computer',
  other: 'Other',
};

let regionNames: Intl.DisplayNames | null | undefined;

/** "India" for "IN"; the code itself if the browser can't name it. */
export function countryName(code: string | null | undefined): string | null {
  if (!code) return null;
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function clickSourceLabel(source: string | null | undefined, host?: string | null): string | null {
  if (!source) return null;
  const label = SOURCE_LABELS[source] ?? source;
  return host && (source === 'other_website' || !SOURCE_LABELS[source]) ? `${label} (${host})` : label;
}

export function placeLabel(city?: string | null, region?: string | null, country?: string | null): string | null {
  const parts = [city, region && region !== city ? region : null, countryName(country)].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** A click breakdown row's label: the API sends codes; show names. */
export function clickRowLabel(group: string, key: string | null, label: string): string {
  if (key === null) return 'Unknown';
  if (group === 'country') return countryName(key) ?? label;
  if (group === 'click_source') return SOURCE_LABELS[key] ?? label;
  if (group === 'device') return DEVICE_LABELS[key] ?? label;
  if (group === 'city') {
    const [city, region, country] = key.split('|');
    return placeLabel(city, region, country) ?? label;
  }
  return label;
}

export const CLICK_GROUPS = new Set(['click_source', 'device', 'country', 'city']);
