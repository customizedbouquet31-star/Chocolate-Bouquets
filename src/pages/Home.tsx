import { useState, useEffect, useCallback } from 'react';
import Hero from '../components/home/Hero';
import CategoryScroller from '../components/home/CategoryScroller';
import ProductCarousel from '../components/home/ProductCarousel';
import InstagramReels from '../components/home/InstagramReels';
import Reviews from '../components/home/Reviews';
import Coupon from '../components/home/Coupon';
import CustomizationCTA from '../components/home/CustomizationCTA';
import SearchBar from '../components/common/SearchBar';
import { fetchAllProducts, subscribeCatalogUpdates } from '../lib/catalog';
import { getCached } from '../lib/cache';
import { useSEO } from '../hooks/useSEO';
import type { Product } from '../types';

export default function Home() {
  useSEO({
    title: 'The Chocolate Bouquet | Custom Chocolate Bouquets, Flower Bouquets & Luxury Hampers',
    description:
      'Shop handcrafted chocolate bouquets, fresh & forever flower bouquets, polaroid photo bouquets, and customized luxury gift hampers at The Chocolate Bouquet. Pan-India delivery.',
    canonicalPath: '/',
  });

  const [bestSellers, setBestSellers] = useState<Product[]>(() => {
    const cached = getCached<Product[]>('all_products');
    if (cached && cached.length > 0) {
      const bs = cached.filter((p) => p.is_bestseller);
      return bs.length > 0 ? bs : cached.slice(0, 10);
    }
    return [];
  });

  const [newLaunches, setNewLaunches] = useState<Product[]>(() => {
    const cached = getCached<Product[]>('all_products');
    if (cached && cached.length > 0) {
      const nl = cached.filter((p) => p.is_new);
      return nl.length > 0 ? nl : cached.slice(0, 10);
    }
    return [];
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadProducts = useCallback(async (forceRefresh = false) => {
    try {
      const data = await fetchAllProducts({ forceRefresh });
      setErrorMsg(null);
      if (data.length > 0) {
        const bs = data.filter((p) => p.is_bestseller);
        const nl = data.filter((p) => p.is_new);
        setBestSellers(bs.length > 0 ? bs : data.slice(0, 10));
        setNewLaunches(nl.length > 0 ? nl : data.slice(0, 10));
      } else {
        setBestSellers([]);
        setNewLaunches([]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load products right now.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      if (!active) return;
      await loadProducts(false);
    }
    void init();
    const unsub = subscribeCatalogUpdates(() => {
      void loadProducts(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadProducts]);

  return (
    <div className="flex flex-col">
      <main>
        <Hero />

        {/* Visible Storefront Search Bar */}
        <section className="bg-white py-5 px-4 sm:px-6 border-b border-lavender-100/70">
          <div className="max-w-2xl mx-auto">
            <SearchBar />
          </div>
        </section>

        <CategoryScroller />

        {errorMsg && bestSellers.length === 0 && (
          <div className="mx-6 my-6 p-6 bg-white rounded-2xl border border-rose-200 text-center">
            <p className="text-sm font-semibold text-rose-700 mb-3">{errorMsg}</p>
            <button
              onClick={() => void loadProducts(true)}
              className="px-6 py-2 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
            >
              Retry Loading Store
            </button>
          </div>
        )}

        <ProductCarousel
          title="BEST SELLERS"
          products={bestSellers}
          bgColor="bg-lavender-100"
        />
        <InstagramReels />
        <ProductCarousel
          title="NEW LAUNCHES"
          products={newLaunches}
          bgColor="bg-lavender-100"
        />
        <Coupon />
        <Reviews />
        <CustomizationCTA />
      </main>
    </div>
  );
}
