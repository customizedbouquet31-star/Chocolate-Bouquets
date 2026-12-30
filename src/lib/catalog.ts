import { supabase, isSupabaseConfigured, supabaseConfigError } from './supabase';
import {
  getCached,
  setCached,
  dedupeFetch,
  isCacheFresh,
  invalidateCatalogCache,
  subscribeCrossTabInvalidation,
} from './cache';
import { getDefaultCategoryImage } from './categories';
import type { Category, Product, ProductImage } from '../types';

const PAGE_SIZE = 1000;
const MAX_READ_RETRIES = 2;

let latestProductRequestSeq = 0;
let latestCategoryRequestSeq = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withReadRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_READ_RETRIES; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt < MAX_READ_RETRIES) {
        await sleep(300 * Math.pow(3, attempt));
      }
    }
  }
  throw lastError;
}

export function normalizeProductImages(images?: ProductImage[] | null): ProductImage[] {
  if (!images || images.length === 0) return [];
  return [...images].sort((a, b) => Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)));
}

export function normalizeProduct(product: Product): Product {
  return {
    ...product,
    product_images: normalizeProductImages(product.product_images),
  };
}

export interface FetchOptions {
  forceRefresh?: boolean;
}

/**
 * Fetches the entire public product catalog with deterministic ordering,
 * pagination beyond 1000 records, transient read retries, and stale-request protection.
 */
export async function fetchAllProducts(options: FetchOptions = {}): Promise<Product[]> {
  if (!isSupabaseConfigured) {
    throw new Error(supabaseConfigError || 'Supabase is not configured.');
  }

  const { forceRefresh = false } = options;

  if (!forceRefresh && isCacheFresh('all_products')) {
    const cached = getCached<Product[]>('all_products');
    if (cached) return cached;
  }

  const requestSeq = ++latestProductRequestSeq;

  return dedupeFetch('catalog_products_fetch', async () => {
    const allRows: Product[] = [];
    let from = 0;

    while (true) {
      const to = from + PAGE_SIZE - 1;
      const pageData = await withReadRetry(async () => {
        const { data, error } = await supabase
          .from('products')
          .select('*, product_images(id, product_id, image_url, is_primary)')
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (error) {
          throw new Error(`Failed to load products: ${error.message}`);
        }
        return (data || []) as Product[];
      });

      allRows.push(...pageData.map(normalizeProduct));

      if (pageData.length < PAGE_SIZE) {
        break;
      }
      from += PAGE_SIZE;
    }

    if (requestSeq >= latestProductRequestSeq) {
      setCached('all_products', allRows);
    }

    return allRows;
  });
}

/**
 * Fetches all categories with deterministic ordering, custom image support, and fallback images.
 */
export async function fetchAllCategories(options: FetchOptions = {}): Promise<Category[]> {
  if (!isSupabaseConfigured) {
    throw new Error(supabaseConfigError || 'Supabase is not configured.');
  }

  const { forceRefresh = false } = options;

  if (!forceRefresh && isCacheFresh('all_categories')) {
    const cached = getCached<Category[]>('all_categories');
    if (cached) return cached;
  }

  const requestSeq = ++latestCategoryRequestSeq;

  return dedupeFetch('catalog_categories_fetch', async () => {
    const rows = await withReadRetry(async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });

      if (error) {
        throw new Error(`Failed to load categories: ${error.message}`);
      }
      return (data || []) as Category[];
    });

    const mapped = rows.map((cat) => ({
      ...cat,
      image_url: cat.image_url || getDefaultCategoryImage(cat.slug),
    }));

    if (requestSeq >= latestCategoryRequestSeq) {
      setCached('all_categories', mapped);
      setCached('mapped_categories', mapped);
    }

    return mapped;
  });
}

export async function fetchProductById(productId: string): Promise<Product | null> {
  if (!isSupabaseConfigured) {
    throw new Error(supabaseConfigError || 'Supabase is not configured.');
  }

  return withReadRetry(async () => {
    const { data, error } = await supabase
      .from('products')
      .select('*, product_images(id, product_id, image_url, is_primary)')
      .eq('id', productId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to load product: ${error.message}`);
    }

    return data ? normalizeProduct(data as Product) : null;
  });
}

/**
 * Subscribes to Supabase Realtime changes (products, product_images, categories),
 * window focus, online connectivity, and cross-tab cache invalidation.
 */
export function subscribeCatalogUpdates(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const triggerDebouncedRefresh = (invalidate = true) => {
    if (invalidate) {
      invalidateCatalogCache(false);
    }
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      onUpdate();
    }, 150);
  };

  // 1. Cross-tab BroadcastChannel / storage sync
  const unsubscribeCrossTab = subscribeCrossTabInvalidation(() => {
    triggerDebouncedRefresh(false);
  });

  // 2. Focus & online revalidation
  const handleFocus = () => {
    if (!isCacheFresh('all_products')) {
      triggerDebouncedRefresh(false);
    }
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && !isCacheFresh('all_products')) {
      triggerDebouncedRefresh(false);
    }
  };
  const handleOnline = () => {
    triggerDebouncedRefresh(true);
  };

  window.addEventListener('focus', handleFocus);
  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('online', handleOnline);

  // 3. Supabase Realtime (best-effort with graceful fallback)
  let channel: ReturnType<typeof supabase.channel> | null = null;
  if (isSupabaseConfigured) {
    try {
      channel = supabase
        .channel('storefront-catalog-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
          triggerDebouncedRefresh(true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'product_images' }, () => {
          triggerDebouncedRefresh(true);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, () => {
          triggerDebouncedRefresh(true);
        })
        .subscribe();
    } catch {
      // Realtime unavailable; focus/online/SWR fallback continues working
    }
  }

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    unsubscribeCrossTab();
    window.removeEventListener('focus', handleFocus);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('online', handleOnline);
    if (channel) {
      void supabase.removeChannel(channel);
    }
  };
}

