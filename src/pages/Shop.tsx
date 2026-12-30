import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronDown, X } from 'lucide-react';
import ProductGrid from '../components/product/ProductGrid';
import SearchBar from '../components/common/SearchBar';
import { fetchAllProducts, fetchAllCategories, subscribeCatalogUpdates } from '../lib/catalog';
import { getCached } from '../lib/cache';
import { matchesProductSearch } from '../lib/categories';
import { useSEO } from '../hooks/useSEO';
import type { Product, Category } from '../types';

const sortOptions = [
  { id: 'featured', label: 'Featured' },
  { id: 'new', label: 'Newest Arrivals' },
  { id: 'price-asc', label: 'Price: Low to High' },
  { id: 'price-desc', label: 'Price: High to Low' },
];

const PRODUCTS_PER_PAGE = 24;

export default function Shop() {
  useSEO({
    title: 'Shop All Bouquets & Hampers | The Chocolate Bouquet',
    description:
      'Explore all custom chocolate bouquets, flower bouquets, polaroid photo bouquets, men’s & women’s hampers, and festive gifts crafted by The Chocolate Bouquet.',
    keywords:
      'shop chocolate bouquets, buy bouquets online, flower bouquets, custom gift hampers, polaroid bouquets, the chocolate bouquet shop',
    canonicalPath: '/shop',
  });

  const [sort, setSort] = useState('featured');
  const [products, setProducts] = useState<Product[]>(() => getCached<Product[]>('all_products') || []);
  const [categories, setCategories] = useState<Category[]>(() => getCached<Category[]>('all_categories') || []);
  const [loading, setLoading] = useState(() => !getCached<Product[]>('all_products'));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PER_PAGE);
  const [searchParams, setSearchParams] = useSearchParams();
  const searchFilter = searchParams.get('search') || '';

  const [filters, setFilters] = useState({
    customizable: false,
    newArrivals: false,
    bestsellers: false,
  });

  const loadShopData = useCallback(async (forceRefresh = false) => {
    try {
      const [prods, cats] = await Promise.all([
        fetchAllProducts({ forceRefresh }),
        fetchAllCategories({ forceRefresh }),
      ]);
      setErrorMsg(null);
      setProducts(prods);
      setCategories(cats);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load products.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      if (!active) return;
      await loadShopData(false);
    }
    void init();
    const unsub = subscribeCatalogUpdates(() => {
      void loadShopData(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [loadShopData]);

  const categoryNameMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (activeCategory && p.category_id !== activeCategory) return false;
      if (filters.customizable && !p.is_customizable) return false;
      if (filters.newArrivals && !p.is_new) return false;
      if (filters.bestsellers && !p.is_bestseller) return false;
      if (searchFilter) {
        const catName = p.category_id ? categoryNameMap.get(p.category_id) : undefined;
        if (!matchesProductSearch(p, searchFilter, catName)) return false;
      }
      return true;
    });
  }, [products, activeCategory, filters, searchFilter, categoryNameMap]);

  const sortedProducts = useMemo(() => {
    return [...filteredProducts].sort((a, b) => {
      if (sort === 'price-asc') return a.price - b.price;
      if (sort === 'price-desc') return b.price - a.price;
      if (sort === 'new') return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      return a.is_bestseller === b.is_bestseller ? 0 : a.is_bestseller ? -1 : 1;
    });
  }, [filteredProducts, sort]);

  const visibleProducts = useMemo(() => sortedProducts.slice(0, visibleCount), [sortedProducts, visibleCount]);
  const hasMore = visibleCount < sortedProducts.length;

  const updateSearchUrl = (val: string) => {
    const next = new URLSearchParams(searchParams);
    if (val.trim()) {
      next.set('search', val.trim());
    } else {
      next.delete('search');
    }
    setSearchParams(next, { replace: true });
    setVisibleCount(PRODUCTS_PER_PAGE);
  };

  const clearAllFilters = () => {
    setActiveCategory(null);
    setFilters({ customizable: false, newArrivals: false, bestsellers: false });
    setVisibleCount(PRODUCTS_PER_PAGE);
    if (searchFilter) {
      const next = new URLSearchParams(searchParams);
      next.delete('search');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="bg-white min-h-dvh">
      {/* Hero Banner */}
      <section className="relative pt-8 pb-6 md:pt-10 md:pb-8 overflow-hidden bg-gradient-to-br from-lavender-50 via-white to-primary/5">
        <div className="absolute top-0 right-0 w-[450px] h-[450px] bg-primary/10 rounded-full blur-2xl -translate-y-1/2 translate-x-1/3 pointer-events-none transform-gpu"></div>
        <div className="absolute bottom-0 left-0 w-[350px] h-[350px] bg-rose-200/20 rounded-full blur-2xl translate-y-1/2 -translate-x-1/2 pointer-events-none transform-gpu"></div>

        <div className="w-full px-6 md:px-12 relative z-10 flex flex-col items-center text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
            className="w-full max-w-2xl"
          >
            <span className="text-primary font-bold tracking-widest text-sm uppercase mb-2 block">The Collection</span>
            <h1 className="font-serif text-4xl sm:text-5xl md:text-7xl text-plum-950 mb-3 leading-tight">All Products</h1>
            <p className="text-base sm:text-lg text-plum-900/60 max-w-2xl mx-auto mb-6">
              Browse our complete collection of premium gifting options, meticulously crafted for your special moments.
            </p>
            <SearchBar
              initialValue={searchFilter}
              showSuggestions={false}
              onSearchChange={updateSearchUrl}
              onSubmitSearch={updateSearchUrl}
            />
          </motion.div>
        </div>
      </section>

      {/* Main Content */}
      <div className="w-full px-4 md:px-12 pb-12 md:pb-20 -mt-2 relative z-20">
        {/* Toolbar */}
        <div className="flex flex-col md:flex-row justify-between items-center bg-white/95 p-4 rounded-2xl shadow-sm border border-lavender-100 mb-8 gap-4">
          <div className="flex flex-wrap items-center gap-3 pl-2">
            <span className="text-sm font-bold text-plum-900/50 uppercase tracking-wider">
              Showing {visibleProducts.length} of {sortedProducts.length} Results
            </span>
            {searchFilter && (
              <div className="flex items-center gap-2 px-4 py-1.5 bg-lavender-50 rounded-full text-xs font-bold tracking-widest text-plum-950 border border-lavender-100">
                SEARCH: &ldquo;{searchFilter}&rdquo;
                <button
                  onClick={() => updateSearchUrl('')}
                  aria-label="Clear search filter"
                  className="p-1 hover:bg-white rounded-full transition-colors ml-1"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            {(activeCategory || filters.customizable || filters.newArrivals || filters.bestsellers || searchFilter) && (
              <button
                onClick={clearAllFilters}
                className="text-xs font-bold text-primary hover:underline uppercase tracking-wider"
              >
                Clear All
              </button>
            )}
          </div>

          {/* Sort Dropdown */}
          <div className="relative w-full md:w-auto">
            <button
              onClick={() => setIsSortOpen(!isSortOpen)}
              className="w-full md:w-64 flex items-center justify-between px-6 py-3 bg-lavender-50 text-plum-950 text-sm font-bold tracking-wider rounded-xl hover:bg-lavender-100 transition-colors"
            >
              <span>{sortOptions.find((o) => o.id === sort)?.label.toUpperCase()}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${isSortOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {isSortOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-xl border border-lavender-100 overflow-hidden z-50"
                >
                  {sortOptions.map((option) => (
                    <button
                      key={option.id}
                      onClick={() => {
                        setSort(option.id);
                        setIsSortOpen(false);
                      }}
                      className={`w-full text-left px-6 py-3 text-sm font-bold tracking-wider transition-colors ${
                        sort === option.id ? 'bg-primary text-white' : 'text-plum-950 hover:bg-lavender-50'
                      }`}
                    >
                      {option.label.toUpperCase()}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row gap-12">
          {/* Sidebar */}
          <aside className="w-full lg:w-64 flex-shrink-0">
            <div className="sticky top-32">
              <h2 className="font-bold text-xs uppercase tracking-widest text-plum-900/40 mb-6">Categories</h2>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => {
                    setActiveCategory(null);
                    setVisibleCount(PRODUCTS_PER_PAGE);
                  }}
                  className={`text-left px-4 py-2.5 rounded-xl text-sm font-bold tracking-wider transition-all ${
                    !activeCategory ? 'bg-plum-950 text-white shadow-md' : 'text-plum-900/70 hover:bg-lavender-50'
                  }`}
                >
                  ALL ITEMS
                </button>
                {loading ? (
                  <div className="px-4 py-2 text-sm text-plum-900/40 animate-pulse">Loading categories...</div>
                ) : (
                  categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setActiveCategory(c.id);
                        setVisibleCount(PRODUCTS_PER_PAGE);
                      }}
                      className={`text-left px-4 py-2.5 rounded-xl text-sm font-bold tracking-wider uppercase transition-all ${
                        activeCategory === c.id ? 'bg-plum-950 text-white shadow-md' : 'text-plum-900/70 hover:bg-lavender-50'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))
                )}
              </div>

              <div className="w-full h-px bg-lavender-100 my-8"></div>

              <h2 className="font-bold text-xs uppercase tracking-widest text-plum-900/40 mb-6">Filters</h2>
              <div className="flex flex-col gap-4">
                <label className="flex items-center gap-4 cursor-pointer group">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={filters.customizable}
                      onChange={(e) => setFilters((f) => ({ ...f, customizable: e.target.checked }))}
                    />
                    <div className="w-6 h-6 rounded-lg border-2 border-lavender-200 bg-white peer-checked:bg-primary peer-checked:border-primary transition-all flex items-center justify-center group-hover:border-primary/50">
                      <Check className="w-3.5 h-3.5 text-white opacity-0 peer-checked:opacity-100 transition-opacity" strokeWidth={3} />
                    </div>
                  </div>
                  <span className="text-sm font-bold text-plum-950 tracking-wider">CUSTOMIZABLE</span>
                </label>

                <label className="flex items-center gap-4 cursor-pointer group">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={filters.newArrivals}
                      onChange={(e) => setFilters((f) => ({ ...f, newArrivals: e.target.checked }))}
                    />
                    <div className="w-6 h-6 rounded-lg border-2 border-lavender-200 bg-white peer-checked:bg-primary peer-checked:border-primary transition-all flex items-center justify-center group-hover:border-primary/50">
                      <Check className="w-3.5 h-3.5 text-white opacity-0 peer-checked:opacity-100 transition-opacity" strokeWidth={3} />
                    </div>
                  </div>
                  <span className="text-sm font-bold text-plum-950 tracking-wider">NEW ARRIVALS</span>
                </label>

                <label className="flex items-center gap-4 cursor-pointer group">
                  <div className="relative">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={filters.bestsellers}
                      onChange={(e) => setFilters((f) => ({ ...f, bestsellers: e.target.checked }))}
                    />
                    <div className="w-6 h-6 rounded-lg border-2 border-lavender-200 bg-white peer-checked:bg-primary peer-checked:border-primary transition-all flex items-center justify-center group-hover:border-primary/50">
                      <Check className="w-3.5 h-3.5 text-white opacity-0 peer-checked:opacity-100 transition-opacity" strokeWidth={3} />
                    </div>
                  </div>
                  <span className="text-sm font-bold text-plum-950 tracking-wider">BESTSELLERS</span>
                </label>
              </div>
            </div>
          </aside>

          {/* Product Grid Area */}
          <div className="flex-1 min-w-0">
            {errorMsg ? (
              <div className="p-10 bg-lavender-50/40 rounded-2xl border border-rose-200 text-center">
                <p className="text-rose-700 font-semibold mb-4">{errorMsg}</p>
                <button
                  onClick={() => {
                    setLoading(true);
                    void loadShopData(true);
                  }}
                  className="px-6 py-2.5 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
                >
                  Retry
                </button>
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center h-64">
                <div className="w-12 h-12 border-4 border-lavender-200 border-t-primary rounded-full animate-spin"></div>
              </div>
            ) : sortedProducts.length === 0 ? (
              <div className="p-12 bg-lavender-50/30 rounded-2xl border border-lavender-100 text-center">
                <p className="text-plum-900/70 font-medium mb-4">
                  No products found{searchFilter ? ` for "${searchFilter}"` : ''}.
                </p>
                <button
                  onClick={clearAllFilters}
                  className="px-6 py-2.5 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <ProductGrid products={visibleProducts} />

                {hasMore && (
                  <div className="mt-10 flex justify-center">
                    <button
                      onClick={() => setVisibleCount((c) => c + PRODUCTS_PER_PAGE)}
                      className="px-10 py-4 bg-white border-2 border-plum-950 text-plum-950 font-bold tracking-widest text-sm rounded-full hover:bg-plum-950 hover:text-white transition-all transform hover:-translate-y-1 shadow-xl hover:shadow-plum-950/20 uppercase"
                    >
                      Load More Products ({sortedProducts.length - visibleProducts.length} remaining)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
