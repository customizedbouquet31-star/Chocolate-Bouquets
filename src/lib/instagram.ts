export type InstagramKind = 'reel' | 'p' | 'tv';

export interface ParsedInstagramUrl {
  kind: InstagramKind;
  shortcode: string;
  canonicalUrl: string;
}

const SHORTCODE_REGEX = /^[A-Za-z0-9_-]{4,40}$/;

/**
 * Extracts { kind, shortcode, canonicalUrl } from an Instagram share link
 * (/reel/, /reels/, /p/, /tv/). Returns null for non-Instagram URLs.
 */
export function parseInstagramUrl(rawUrl: string): ParsedInstagramUrl | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 'instagram.com' && !host.endsWith('.instagram.com')) {
    return null;
  }

  const match = parsed.pathname.match(/^\/(reels?|p|tv)\/([A-Za-z0-9_-]{4,40})(?:\/|$)/i);
  if (!match) return null;

  const rawKind = match[1].toLowerCase();
  const kind: InstagramKind = rawKind === 'reels' ? 'reel' : (rawKind as InstagramKind);
  const shortcode = match[2];

  if (!SHORTCODE_REGEX.test(shortcode)) return null;

  return {
    kind,
    shortcode,
    canonicalUrl: `https://www.instagram.com/${kind}/${shortcode}/`,
  };
}

/**
 * Returns false if the URL is an Instagram page link rather than a direct video/media URL.
 */
export function isDirectVideoAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (parseInstagramUrl(trimmed)) return false;

  try {
    const parsed = new URL(trimmed, 'https://localhost');
    if (parsed.hostname.toLowerCase().includes('instagram.com')) {
      return false;
    }
  } catch {
    if (trimmed.toLowerCase().includes('instagram.com')) {
      return false;
    }
  }

  return true;
}

/**
 * Maps a stored reel URL to a playable video source:
 * - Direct .mp4 / Supabase Storage / /api/instagram-reel/stream URLs are returned as-is.
 * - Legacy raw instagram.com/reel/... URLs are mapped to /api/instagram-reel/stream?code=<SHORTCODE>.
 */
export function getReelPlaybackUrl(url: string): string {
  const parsed = parseInstagramUrl(url);
  if (parsed) {
    return `/api/instagram-reel/stream?code=${encodeURIComponent(parsed.shortcode)}&kind=${parsed.kind}`;
  }
  return url;
}
