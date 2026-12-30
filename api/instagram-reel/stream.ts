import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchInstagramMetadata,
  isAllowedStreamHost,
  SHORTCODE_REGEX,
  type InstagramKind,
} from '../_lib/instagram.js';

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_DOWNLOAD_BYTES = 48 * 1024 * 1024;

interface CacheEntry {
  url: string;
  expiresAt: number;
}

const streamCache = new Map<string, CacheEntry>();

function resolveKind(rawKind: string | null): InstagramKind {
  if (rawKind === 'p' || rawKind === 'tv') return rawKind;
  return 'reel';
}

async function resolveVideoUrl(kind: InstagramKind, shortcode: string): Promise<string | null> {
  const cacheKey = `${kind}:${shortcode}`;
  const cached = streamCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() && isAllowedStreamHost(cached.url)) {
    return cached.url;
  }

  const meta = await fetchInstagramMetadata(kind, shortcode);
  if (meta.videoUrl && isAllowedStreamHost(meta.videoUrl)) {
    streamCache.set(cacheKey, {
      url: meta.videoUrl,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return meta.videoUrl;
  }

  return null;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end('Method not allowed');
    return;
  }

  const requestUrl = new URL(req.url || '/', 'https://localhost');
  const code = (requestUrl.searchParams.get('code') || '').trim();
  const kind = resolveKind(requestUrl.searchParams.get('kind'));
  const downloadMode = requestUrl.searchParams.get('download') === '1';

  if (!SHORTCODE_REGEX.test(code)) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Invalid Instagram shortcode.' }));
    return;
  }

  try {
    const videoUrl = await resolveVideoUrl(kind, code);
    if (!videoUrl) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Video stream unavailable for this reel.' }));
      return;
    }

    if (downloadMode) {
      const upstream = await fetch(videoUrl);
      if (!upstream.ok) {
        res.statusCode = 502;
        res.end('Failed to download Instagram video bytes.');
        return;
      }

      const contentLength = Number(upstream.headers.get('content-length') || '0');
      if (contentLength > MAX_DOWNLOAD_BYTES) {
        res.statusCode = 413;
        res.end('Video exceeds 48 MB limit.');
        return;
      }

      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (buffer.byteLength > MAX_DOWNLOAD_BYTES) {
        res.statusCode = 413;
        res.end('Video exceeds 48 MB limit.');
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(buffer.byteLength));
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.end(req.method === 'HEAD' ? undefined : buffer);
      return;
    }

    // Stream fallback: 307 Temporary Redirect for native HTTP byte-range seeking
    res.statusCode = 307;
    res.setHeader('Location', videoUrl);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.end();
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Failed to resolve reel stream.',
      })
    );
  }
}
