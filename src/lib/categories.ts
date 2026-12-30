import type { Category, Product } from '../types';

const LEGACY_CATEGORY_SLUGS: Record<string, string> = {
  'polaroid-photo-bouquets': 'polaroid-photo-bouquet',
  'polaroid-bouquets': 'polaroid-photo-bouquet',
  'polaroid-bouquet': 'polaroid-photo-bouquet',
  'men-hampers': 'mens-hampers',
  'women-hampers': 'womens-hampers',
  'cards-and-letters': 'cards-letters',
  'chocolate-bouquet': 'chocolate-bouquets',
  'flower-bouquet': 'flower-bouquets',
  'theme-bouquet': 'theme-bouquets',
  'festive-find': 'festive-finds',
};

export const DEFAULT_CATEGORY_IMAGES: Record<string, string> = {
  'chocolate-bouquets': '/categories/chocolate.webp',
  'flower-bouquets': '/categories/flower.webp',
  'polaroid-photo-bouquet': '/categories/polaroid.webp',
  'mens-hampers': '/categories/mens.webp',
  'womens-hampers': '/categories/womens.webp',
  'theme-bouquets': '/categories/theme.webp',
  'festive-finds': '/categories/festival.webp',
  'cards-letters': '/categories/cards.webp',
};

export function getDefaultCategoryImage(slug: string): string {
  const normalized = slug.toLowerCase().trim();
  if (DEFAULT_CATEGORY_IMAGES[normalized]) {
    return DEFAULT_CATEGORY_IMAGES[normalized];
  }
  const legacyTarget = LEGACY_CATEGORY_SLUGS[normalized];
  if (legacyTarget && DEFAULT_CATEGORY_IMAGES[legacyTarget]) {
    return DEFAULT_CATEGORY_IMAGES[legacyTarget];
  }
  return '/logo.webp';
}

/**
 * Exact category resolution by slug, ID, or explicit legacy slug alias.
 * Never uses substring matching (e.g. "mens" inside "womens") so categories never cross-contaminate.
 */
export function resolveCategoryBySlugOrId(
  categories: Category[],
  slugOrId: string | undefined | null
): Category | null {
  if (!slugOrId || categories.length === 0) return null;
  const raw = slugOrId.trim();
  const normalized = raw.toLowerCase();

  // 1. Exact slug match
  const exactSlug = categories.find((c) => c.slug.toLowerCase() === normalized);
  if (exactSlug) return exactSlug;

  // 2. Exact ID match
  const exactId = categories.find((c) => c.id === raw);
  if (exactId) return exactId;

  // 3. Explicit legacy slug alias match
  const canonicalSlug = LEGACY_CATEGORY_SLUGS[normalized];
  if (canonicalSlug) {
    const legacyMatch = categories.find((c) => c.slug.toLowerCase() === canonicalSlug);
    if (legacyMatch) return legacyMatch;
  }

  return null;
}

/**
 * Normalizes text for search: lowercases, removes punctuation/hyphens, collapses spaces.
 */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compact alphanumeric form (e.g. "VV 800", "VV-800", "VV800" all become "vv800").
 */
export function compactSearchText(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Matches a product against a search query across name, description, category name, and ID.
 * Supports partial keywords, multi-word queries, and punctuation/whitespace variants like VV 800 / VV800 / VV-800.
 */
export function matchesProductSearch(
  product: Product,
  query: string,
  categoryName?: string
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;

  const haystackRaw = `${product.name} ${product.description || ''} ${categoryName || ''} ${product.id}`;
  const haystackNormalized = normalizeSearchText(haystackRaw);
  const haystackCompact = compactSearchText(haystackRaw);
  const compactQuery = compactSearchText(query);

  if (compactQuery && haystackCompact.includes(compactQuery)) {
    return true;
  }

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  return tokens.every(
    (token) => haystackNormalized.includes(token) || haystackCompact.includes(token)
  );
}

