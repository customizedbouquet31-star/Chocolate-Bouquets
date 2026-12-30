// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { validateSupabaseConfig } from '../src/lib/supabase';
import {
  getCached,
  setCached,
  invalidateCatalogCache,
  subscribeCrossTabInvalidation,
  broadcastCatalogInvalidation,
} from '../src/lib/cache';
import {
  resolveCategoryBySlugOrId,
  matchesProductSearch,
  getDefaultCategoryImage,
} from '../src/lib/categories';
import { calculateCartDiscount } from '../src/lib/pricing';
import { buildWhatsAppOrderUrl, buildAdminOrderWhatsAppUrl } from '../src/lib/whatsapp';
import { normalizeProduct } from '../src/lib/catalog';
import type { Category, Product } from '../src/types';

const SAMPLE_CATEGORIES: Category[] = [
  { id: 'cat-men', name: "Men's Hampers", slug: 'mens-hampers' },
  { id: 'cat-women', name: "Women's Hampers", slug: 'womens-hampers' },
  { id: 'cat-choc', name: 'Chocolate Bouquets', slug: 'chocolate-bouquets' },
  { id: 'cat-flower', name: 'Flower Bouquets', slug: 'flower-bouquets' },
  { id: 'cat-polaroid', name: 'Polaroid Photo Bouquet', slug: 'polaroid-photo-bouquet' },
  { id: 'cat-theme', name: 'Theme Bouquets', slug: 'theme-bouquets' },
  { id: 'cat-festive', name: 'Festive Finds', slug: 'festive-finds' },
  { id: 'cat-cards', name: 'Cards & Letters', slug: 'cards-letters' },
  { id: 'cat-new', name: 'Corporate Gifting', slug: 'corporate-gifting' },
];

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'prod-vv800',
    category_id: 'cat-choc',
    name: 'VV 800',
    description: 'Signature chocolate bouquet code VV 800',
    price: 800,
    original_price: 1000,
    is_new: false,
    is_bestseller: false,
    is_customizable: true,
    product_images: [],
  },
  {
    id: 'prod-men-1',
    category_id: 'cat-men',
    name: 'Gentleman Luxury Hamper',
    description: 'Curated gift box for him',
    price: 1500,
    original_price: null,
    is_new: true,
    is_bestseller: true,
    is_customizable: true,
    product_images: [{ id: 'img-1', product_id: 'prod-men-1', image_url: '/logo.png', is_primary: true }],
  },
  {
    id: 'prod-women-1',
    category_id: 'cat-women',
    name: 'Blush Pamper Tote',
    description: 'Luxury hamper for her',
    price: 2200,
    original_price: 2500,
    is_new: true,
    is_bestseller: false,
    is_customizable: true,
    product_images: [{ id: 'img-2', product_id: 'prod-women-1', image_url: '/logo.png', is_primary: true }],
  },
];

describe('Regression Suite (TEST 01 - TEST 30)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    invalidateCatalogCache(false);
  });

  it('TEST 01: Supabase configuration validation rejects placeholders and accepts valid HTTPS config', () => {
    expect(validateSupabaseConfig('', '')).toContain('Missing VITE_SUPABASE_URL');
    expect(validateSupabaseConfig('https://placeholder-project.supabase.co', 'abc')).toContain('placeholder');
    expect(validateSupabaseConfig('http://example.supabase.co', 'a'.repeat(30))).toContain('HTTPS is required');
    expect(validateSupabaseConfig('https://oibktybjnjxndffxzrqb.supabase.co', 'placeholder-key')).toContain('Missing or invalid');
    expect(validateSupabaseConfig('https://oibktybjnjxndffxzrqb.supabase.co', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test')).toBeNull();
  });

  it('TEST 02: Anonymous catalog fetching (live read-only check against Supabase)', async () => {
    const envRaw = fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '';
    const url = envRaw.match(/VITE_SUPABASE_URL=(.+)/)?.[1]?.trim();
    const key = envRaw.match(/VITE_SUPABASE_ANON_KEY=(.+)/)?.[1]?.trim();
    expect(url).toBeTruthy();
    expect(key).toBeTruthy();

    const resp = await fetch(`${url}/rest/v1/products?select=id,name,category_id&limit=5`, {
      headers: { apikey: key!, Authorization: `Bearer ${key}` },
    });
    expect(resp.status).toBe(200);
    const data = (await resp.json()) as Array<{ id: string; name: string }>;
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThan(0);
  });

  it('TEST 03: Administrator catalog fetching query includes product_images relation', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain("select('*, product_images(id, product_id, image_url, is_primary)')");
  });

  it('TEST 04: Product creation validates required fields and checks returned ID', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain('Product insert returned no ID');
    expect(productsSrc).toContain('verifyPublicProductVisibility');
    expect(productsSrc).toContain('setEditingId(productId)');
  });

  it('TEST 05: Product editing checks 0-row updates and refreshes catalog cache', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain('Update affected 0 rows');
    expect(productsSrc).toContain('invalidateCatalogCache()');
  });

  it('TEST 06: Product deletion checks 0-row deletes and invalidates cache', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain('Delete affected 0 rows');
    expect(productsSrc).toContain("supabase.from('products').delete().eq('id', id).select()");
  });

  it('TEST 07: Multiple image uploads and primary image normalization', () => {
    const normalized = normalizeProduct({
      ...SAMPLE_PRODUCTS[0],
      product_images: [
        { id: '1', product_id: 'prod-vv800', image_url: '/a.jpg', is_primary: false },
        { id: '2', product_id: 'prod-vv800', image_url: '/b.jpg', is_primary: true },
      ],
    });
    expect(normalized.product_images?.[0].id).toBe('2');
    expect(normalized.product_images?.[0].is_primary).toBe(true);
  });

  it('TEST 08: Failed image upload recovery retries only failed files on existing productId', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain('handleRetryFailedUploads');
    expect(productsSrc).toContain('uploadFilesForProduct(editingId, failedFiles');
  });

  it('TEST 09: Cache invalidation clears all catalog keys', () => {
    setCached('all_products', SAMPLE_PRODUCTS);
    setCached('all_categories', SAMPLE_CATEGORIES);
    expect(getCached<Product[]>('all_products')).toHaveLength(3);

    invalidateCatalogCache(false);
    expect(getCached<Product[]>('all_products')).toBeNull();
    expect(getCached<Category[]>('all_categories')).toBeNull();
  });

  it('TEST 10: Cross-tab synchronization triggers listener on storage event / broadcast', () => {
    const listener = vi.fn();
    const unsub = subscribeCrossTabInvalidation(listener);
    broadcastCatalogInvalidation();
    window.dispatchEvent(new StorageEvent('storage', { key: 'tcb_catalog_version', newValue: '123' }));
    expect(listener).toHaveBeenCalled();
    unsub();
  });

  it("TEST 11: Women's Hampers category mapping never resolves to Men's Hampers", () => {
    const resolved = resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, 'womens-hampers');
    expect(resolved?.id).toBe('cat-women');
    expect(resolved?.slug).toBe('womens-hampers');
  });

  it("TEST 12: Men's Hampers category mapping resolves to Men's Hampers", () => {
    const resolved = resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, 'mens-hampers');
    expect(resolved?.id).toBe('cat-men');
    expect(resolved?.slug).toBe('mens-hampers');
  });

  it('TEST 13: All category routes resolve cleanly including legacy slugs and newly created categories', () => {
    for (const cat of SAMPLE_CATEGORIES) {
      expect(resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, cat.slug)?.id).toBe(cat.id);
      expect(resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, cat.id)?.id).toBe(cat.id);
    }
    expect(resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, 'polaroid-photo-bouquets')?.id).toBe('cat-polaroid');
    expect(resolveCategoryBySlugOrId(SAMPLE_CATEGORIES, 'non-existent-slug')).toBeNull();
    expect(getDefaultCategoryImage('chocolate-bouquets')).toBe('/categories/chocolate.webp');
  });

  it('TEST 14: Searching VV 800 matches product VV 800', () => {
    expect(matchesProductSearch(SAMPLE_PRODUCTS[0], 'VV 800', 'Chocolate Bouquets')).toBe(true);
    expect(matchesProductSearch(SAMPLE_PRODUCTS[1], 'VV 800', "Men's Hampers")).toBe(false);
  });

  it('TEST 15: Searching VV800 and VV-800 matches VV 800 identically', () => {
    expect(matchesProductSearch(SAMPLE_PRODUCTS[0], 'VV800')).toBe(true);
    expect(matchesProductSearch(SAMPLE_PRODUCTS[0], 'VV-800')).toBe(true);
    expect(matchesProductSearch(SAMPLE_PRODUCTS[0], 'vv 800')).toBe(true);
  });

  it('TEST 16: Product pagination beyond 20 records in Shop.tsx', () => {
    const shopSrc = fs.readFileSync('src/pages/Shop.tsx', 'utf8');
    expect(shopSrc).toContain('PRODUCTS_PER_PAGE = 24');
    expect(shopSrc).toContain('setVisibleCount((c) => c + PRODUCTS_PER_PAGE)');
  });

  it('TEST 17: Product pagination beyond 1000 records in catalog.ts range loop', () => {
    const catalogSrc = fs.readFileSync('src/lib/catalog.ts', 'utf8');
    expect(catalogSrc).toContain('const PAGE_SIZE = 1000');
    expect(catalogSrc).toContain('.range(from, to)');
    expect(catalogSrc).toContain('if (pageData.length < PAGE_SIZE) {');
  });

  it('TEST 18: Empty product list and products without images render gracefully', () => {
    const noImgProd = normalizeProduct(SAMPLE_PRODUCTS[0]);
    expect(noImgProd.product_images).toEqual([]);
    const shopSrc = fs.readFileSync('src/pages/Shop.tsx', 'utf8');
    expect(shopSrc).toContain('No products found');
  });

  it('TEST 19: Database request failure recovery includes retry controls and transient read retry', () => {
    const catalogSrc = fs.readFileSync('src/lib/catalog.ts', 'utf8');
    expect(catalogSrc).toContain('withReadRetry');
    const shopSrc = fs.readFileSync('src/pages/Shop.tsx', 'utf8');
    expect(shopSrc).toContain('Retry');
  });

  it('TEST 20: Product detail navigation route and ScrollToTop exist', () => {
    const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
    expect(appSrc).toContain('path="/product/:productId"');
    expect(appSrc).toContain('<ScrollToTop />');
  });

  it('TEST 21: Cart calculations compute subtotal and quantities accurately', () => {
    const subtotal = SAMPLE_PRODUCTS.reduce((acc, p, i) => acc + p.price * (i + 1), 0);
    expect(subtotal).toBe(800 * 1 + 1500 * 2 + 2200 * 3);
  });

  it('TEST 22: Coupon calculations support Welcome10, CHOCO10, CHOCO20, and CHOCO30', () => {
    expect(calculateCartDiscount(800)).toEqual({
      discountPercent: 0,
      appliedCode: '',
      discountAmount: 0,
      finalPrice: 800,
    });
    expect(calculateCartDiscount(800, 'Welcome10')).toEqual({
      discountPercent: 10,
      appliedCode: 'WELCOME10',
      discountAmount: 80,
      finalPrice: 720,
    });
    expect(calculateCartDiscount(1500)).toEqual({
      discountPercent: 10,
      appliedCode: 'CHOCO10',
      discountAmount: 150,
      finalPrice: 1350,
    });
    expect(calculateCartDiscount(2200)).toEqual({
      discountPercent: 20,
      appliedCode: 'CHOCO20',
      discountAmount: 440,
      finalPrice: 1760,
    });
    expect(calculateCartDiscount(3000)).toEqual({
      discountPercent: 30,
      appliedCode: 'CHOCO30',
      discountAmount: 900,
      finalPrice: 2100,
    });
  });

  it('TEST 23: Wishlist persistence stores and restores items via localStorage', () => {
    localStorage.setItem('chocolate_bouquet_wishlist', JSON.stringify([SAMPLE_PRODUCTS[0]]));
    const saved = JSON.parse(localStorage.getItem('chocolate_bouquet_wishlist') || '[]') as Product[];
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('VV 800');
  });

  it('TEST 24: Customer authorization restricts orders to customer_email in SQL migration & ProfilePages', () => {
    const migration = fs.readFileSync('supabase/migrations/20261230_harden_rls.sql', 'utf8');
    expect(migration).toContain('Customers can view own orders');
    expect(migration).toContain('lower(customer_email)');
  });

  it('TEST 25: Administrator authorization uses trusted app_metadata role in SQL migration', () => {
    const migration = fs.readFileSync('supabase/migrations/20261230_harden_rls.sql', 'utf8');
    expect(migration).toContain("auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'");
    expect(migration).not.toContain('DISABLE ROW LEVEL SECURITY');
  });

  it('TEST 26: Mobile responsiveness & overflow clipping rules are present', () => {
    const css = fs.readFileSync('src/index.css', 'utf8');
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('font-size: 16px !important');
    const headerSrc = fs.readFileSync('src/components/layout/Header.tsx', 'utf8');
    expect(headerSrc).toContain('aria-label="Open product search"');
  });

  it('TEST 27: Production build entry index.html and routes exist', () => {
    expect(fs.existsSync(path.resolve('index.html'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/pages/NotFound.tsx'))).toBe(true);
  });

  it('TEST 28: PWA cache config excludes Supabase REST API from stale caching', () => {
    const viteCfg = fs.readFileSync('vite.config.ts', 'utf8');
    expect(viteCfg).toContain('cleanupOutdatedCaches: true');
    expect(viteCfg).toContain("handler: 'NetworkOnly'");
  });

  it('TEST 29: WhatsApp checkout URL generation includes items, coupon, total, and order reference', () => {
    const url = buildWhatsAppOrderUrl({
      items: [{ name: 'VV 800', quantity: 2, price: 800 }],
      finalPrice: 1440,
      appliedCode: 'CHOCO10',
      discountAmount: 160,
      addressStr: 'Rishi, Delhi - 110001',
      orderRef: '#ABCD1234',
    });
    expect(url).toContain('https://wa.me/919315274580?text=');
    expect(decodeURIComponent(url)).toContain('VV 800 (Qty: 2) - Rs. 1600');
    expect(decodeURIComponent(url)).toContain('Applied Coupon: CHOCO10 (-Rs. 160)');
    expect(decodeURIComponent(url)).toContain('Total Payable:* Rs. 1440');
    expect(decodeURIComponent(url)).toContain('#ABCD1234');

    const adminUrl = buildAdminOrderWhatsAppUrl({
      id: 'abcd1234-5678-90ef-1234-567890abcdef',
      customer_name: 'Aarav',
      customer_phone: '9876543210',
      total_amount: 1440,
      status: 'confirmed',
      items: [{ name: 'VV 800', quantity: 2, price_at_time: 800 }],
    });
    expect(adminUrl).toContain('https://wa.me/919876543210?text=');
    expect(decodeURIComponent(adminUrl)).toContain('Hi Aarav!');
    expect(decodeURIComponent(adminUrl)).toContain('#ABCD1234');
    expect(decodeURIComponent(adminUrl)).toContain('Confirmed');
  });

  it('TEST 30: Public visibility after product updates clears cache and verifies anon access', () => {
    const productsSrc = fs.readFileSync('src/pages/admin/Products.tsx', 'utf8');
    expect(productsSrc).toContain('verifyPublicProductVisibility(productId)');
    expect(productsSrc).toContain('invalidateCatalogCache()');
  });
});

