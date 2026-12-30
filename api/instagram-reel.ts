import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchInstagramMetadata,
  isAllowedImageHost,
  parseInstagramShareUrl,
} from './_lib/instagram.js';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as Record<string, unknown>;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

async function fetchCoverAsDataUrl(coverUrl: string): Promise<string | null> {
  if (!isAllowedImageHost(coverUrl)) return null;
  try {
    const res = await fetch(coverUrl);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 10 * 1024 * 1024) return null;
    return `data:${contentType.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    const rawUrl = typeof body.url === 'string' ? body.url : '';
    const parsed = parseInstagramShareUrl(rawUrl);

    if (!parsed) {
      return sendJson(res, 400, {
        error: 'Please enter a valid Instagram Reel or post URL (e.g. https://www.instagram.com/reel/...).',
      });
    }

    const meta = await fetchInstagramMetadata(parsed.kind, parsed.shortcode);

    if (!meta.videoUrl) {
      return sendJson(res, 422, {
        error:
          'Could not extract a direct video stream from this Instagram link. Make sure the reel is public, or use the Upload MP4 tab.',
      });
    }

    const coverDataUrl = meta.coverUrl ? await fetchCoverAsDataUrl(meta.coverUrl) : null;

    return sendJson(res, 200, {
      shortcode: meta.shortcode,
      kind: meta.kind,
      canonicalUrl: meta.canonicalUrl,
      title: meta.title,
      caption: meta.caption,
      coverDataUrl,
      streamUrl: `/api/instagram-reel/stream?code=${encodeURIComponent(meta.shortcode)}&kind=${meta.kind}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to inspect Instagram reel.';
    return sendJson(res, 500, { error: message });
  }
}
