export type InstagramKind = 'reel' | 'p' | 'tv';

export interface ParsedInstagramLink {
  kind: InstagramKind;
  shortcode: string;
  canonicalUrl: string;
}

export interface ExtractedReelMetadata {
  shortcode: string;
  kind: InstagramKind;
  canonicalUrl: string;
  videoUrl: string | null;
  coverUrl: string | null;
  title: string;
  caption: string;
}

export const SHORTCODE_REGEX = /^[A-Za-z0-9_-]{4,40}$/;

const REQUEST_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Mode': 'navigate',
};

export function parseInstagramShareUrl(rawUrl: string): ParsedInstagramLink | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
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

export function isAllowedHost(
  rawUrl: string,
  allowedSuffixes: readonly string[]
): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return allowedSuffixes.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

export function isAllowedImageHost(rawUrl: string): boolean {
  return isAllowedHost(rawUrl, ['instagram.com', 'cdninstagram.com', 'fbcdn.net']);
}

export function isAllowedStreamHost(rawUrl: string): boolean {
  return isAllowedHost(rawUrl, ['fbcdn.net', 'cdninstagram.com']);
}

export function decodeHtmlAndJsonEscapes(value: string): string {
  return value
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
    .replace(/\\u002f/gi, '/')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\n/g, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#039;|&#39;/g, "'")
    .replace(/&#x2F;/gi, '/')
    .trim();
}

function extractMetaContent(html: string, property: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, 'i'),
    new RegExp(`<meta[^>]+name=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      return decodeHtmlAndJsonEscapes(match[1]);
    }
  }
  return null;
}

function cleanCaptionToTitle(caption: string): string {
  const noHashtags = caption.replace(/(?:\s+#[\p{L}\p{N}_]+)+$/u, '').trim();
  const singleLine = noHashtags.replace(/\s+/g, ' ').trim();
  return singleLine.slice(0, 140);
}

export async function fetchInstagramMetadata(
  kind: InstagramKind,
  shortcode: string
): Promise<ExtractedReelMetadata> {
  const canonicalUrl = `https://www.instagram.com/${kind}/${shortcode}/`;

  const response = await fetch(canonicalUrl, {
    headers: REQUEST_HEADERS,
    redirect: 'follow',
  });

  const html = response.ok ? await response.text() : '';

  // 1. Direct MP4 URL from embedded JSON ("video_versions":[{"url":"..."}]) or OG tags
  let videoUrl: string | null = null;
  const videoVersionsMatch = html.match(
    /"video_versions"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"([^"]+)"/
  );
  if (videoVersionsMatch?.[1]) {
    videoUrl = decodeHtmlAndJsonEscapes(videoVersionsMatch[1]);
  } else {
    const videoUrlJsonMatch = html.match(/"video_url"\s*:\s*"([^"]+)"/);
    if (videoUrlJsonMatch?.[1]) {
      videoUrl = decodeHtmlAndJsonEscapes(videoUrlJsonMatch[1]);
    }
  }
  if (!videoUrl) {
    videoUrl =
      extractMetaContent(html, 'og:video:secure_url') ||
      extractMetaContent(html, 'og:video');
  }
  if (videoUrl && !isAllowedStreamHost(videoUrl)) {
    videoUrl = null;
  }

  // 2. Cover thumbnail URL
  let coverUrl: string | null;
  const candidatesMatch = html.match(
    /"candidates"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"([^"]+)"/
  );
  const firstFrameMatch = html.match(
    /"first_frame"\s*:\s*\{[^}]*?"url"\s*:\s*"([^"]+)"/
  );

  if (candidatesMatch?.[1]) {
    coverUrl = decodeHtmlAndJsonEscapes(candidatesMatch[1]);
  } else if (firstFrameMatch?.[1]) {
    coverUrl = decodeHtmlAndJsonEscapes(firstFrameMatch[1]);
  } else {
    coverUrl = extractMetaContent(html, 'og:image');
  }

  // Fallback to /embed/captioned/ for cover or video_url if main page didn't expose it
  if (!coverUrl || !videoUrl) {
    try {
      const embedRes = await fetch(
        `https://www.instagram.com/${kind}/${shortcode}/embed/captioned/`,
        { headers: REQUEST_HEADERS, redirect: 'follow' }
      );
      if (embedRes.ok) {
        const embedHtml = await embedRes.text();
        if (!videoUrl) {
          const embedVideoMatch = embedHtml.match(/"video_url"\s*:\s*"([^"]+)"/);
          if (embedVideoMatch?.[1]) {
            const candidateVideo = decodeHtmlAndJsonEscapes(embedVideoMatch[1]);
            if (isAllowedStreamHost(candidateVideo)) {
              videoUrl = candidateVideo;
            }
          }
        }
        if (!coverUrl) {
          const embeddedImgMatch =
            embedHtml.match(/class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]+src=["']([^"']+)["']/i) ||
            embedHtml.match(/src=["']([^"']+)["'][^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["']/i);
          if (embeddedImgMatch?.[1]) {
            coverUrl = decodeHtmlAndJsonEscapes(embeddedImgMatch[1]);
          }
        }
      }
    } catch {
      // Ignore fallback embed fetch errors
    }
  }

  if (coverUrl && !isAllowedImageHost(coverUrl)) {
    coverUrl = null;
  }

  // 3. Caption & title
  let caption: string;
  const captionMatch = html.match(/"caption"\s*:\s*\{\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/);
  if (captionMatch?.[1]) {
    caption = decodeHtmlAndJsonEscapes(captionMatch[1]);
  } else {
    caption =
      extractMetaContent(html, 'og:description') ||
      extractMetaContent(html, 'og:title') ||
      '';
  }

  const title = cleanCaptionToTitle(caption);

  return {
    shortcode,
    kind,
    canonicalUrl,
    videoUrl,
    coverUrl,
    title,
    caption,
  };
}
