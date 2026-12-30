import { createClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const SUPABASE_REQUEST_TIMEOUT_MS = 12_000;

export function validateSupabaseConfig(url: string, key: string): string | null {
  if (!url) {
    return 'Missing VITE_SUPABASE_URL environment variable.';
  }
  if (url.includes('placeholder-project')) {
    return 'Invalid VITE_SUPABASE_URL: placeholder URL is not allowed.';
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      return 'Invalid VITE_SUPABASE_URL: HTTPS is required.';
    }
  } catch {
    return 'Invalid VITE_SUPABASE_URL format.';
  }

  if (!key || key === 'placeholder-key' || key.length < 20) {
    return 'Missing or invalid VITE_SUPABASE_ANON_KEY environment variable.';
  }
  return null;
}

export const supabaseConfigError = validateSupabaseConfig(rawUrl, rawKey);
export const isSupabaseConfigured = supabaseConfigError === null;

if (supabaseConfigError) {
  console.error(`[Supabase Configuration Error] ${supabaseConfigError}`);
}

export const fetchWithTimeout: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const externalSignal = init?.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutId = setTimeout(() => {
    controller.abort();
  }, SUPABASE_REQUEST_TIMEOUT_MS);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted && !externalSignal?.aborted) {
      throw new Error(`Request timed out after ${SUPABASE_REQUEST_TIMEOUT_MS / 1000}s. Please check your connection and retry.`, {
        cause: err,
      });
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
};

// If misconfigured, we still instantiate a client with a non-routable local URL so imports don't crash,
// while catalog/auth callers check `isSupabaseConfigured` / `supabaseConfigError` before making requests.
const safeUrl = isSupabaseConfigured ? rawUrl : 'http://127.0.0.1:0';
const safeKey = isSupabaseConfigured ? rawKey : 'invalid-unconfigured-anon-key-000000000000';

export const supabase = createClient(safeUrl, safeKey, {
  global: {
    fetch: fetchWithTimeout,
  },
});
