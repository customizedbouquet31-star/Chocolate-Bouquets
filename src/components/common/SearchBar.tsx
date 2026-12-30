import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, ArrowRight } from 'lucide-react';
import { fetchAllProducts, fetchAllCategories, subscribeCatalogUpdates } from '../../lib/catalog';
import { getCached } from '../../lib/cache';
import { matchesProductSearch } from '../../lib/categories';
import type { Category, Product } from '../../types';

interface SearchBarProps {
  initialValue?: string;
  placeholder?: string;
  onSearchChange?: (value: string) => void;
  onSubmitSearch?: (value: string) => void;
  showSuggestions?: boolean;
  className?: string;
  autoFocus?: boolean;
}

export default function SearchBar({
  initialValue = '',
  placeholder = 'Search bouquets, hampers, or codes (e.g. VV 800)...',
  onSearchChange,
  onSubmitSearch,
  showSuggestions = true,
  className = '',
  autoFocus = false,
}: SearchBarProps) {
  const [query, setQuery] = useState(initialValue);
  const [debouncedQuery, setDebouncedQuery] = useState(initialValue);
  const [prevInitialValue, setPrevInitialValue] = useState(initialValue);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [products, setProducts] = useState<Product[]>(() => getCached<Product[]>('all_products') || []);
  const [categories, setCategories] = useState<Category[]>(() => getCached<Category[]>('all_categories') || []);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  if (initialValue !== prevInitialValue) {
    setPrevInitialValue(initialValue);
    setQuery(initialValue);
    setDebouncedQuery(initialValue);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!showSuggestions) return;

    let mounted = true;
    const loadCatalog = async () => {
      try {
        const [prods, cats] = await Promise.all([fetchAllProducts(), fetchAllCategories()]);
        if (mounted) {
          setProducts(prods);
          setCategories(cats);
        }
      } catch {
        // Ignore; suggestions gracefully fall back to any cached items
      }
    };

    void loadCatalog();
    const unsub = subscribeCatalogUpdates(() => {
      void loadCatalog();
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [showSuggestions]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const categoryMap = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  const matchedProducts = useMemo(() => {
    if (!showSuggestions || !debouncedQuery.trim()) return [];
    return products.filter((p) =>
      matchesProductSearch(p, debouncedQuery, p.category_id ? categoryMap.get(p.category_id) : undefined)
    );
  }, [products, debouncedQuery, categoryMap, showSuggestions]);

  const suggestions = useMemo(() => matchedProducts.slice(0, 6), [matchedProducts]);

  const handleInputChange = (val: string) => {
    setQuery(val);
    setActiveIndex(-1);
    if (showSuggestions && val.trim()) {
      setIsOpen(true);
    }
    onSearchChange?.(val);
  };

  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    setActiveIndex(-1);
    setIsOpen(false);
    onSearchChange?.('');
    inputRef.current?.focus();
  };

  const submitQuery = (val: string) => {
    const trimmed = val.trim();
    setIsOpen(false);
    if (onSubmitSearch) {
      onSubmitSearch(trimmed);
    } else if (trimmed) {
      navigate(`/shop?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/shop');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      const target = suggestions[activeIndex];
      setIsOpen(false);
      navigate(`/product/${target.id}`);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuery(query);
        }}
        role="search"
        aria-label="Search products"
        className="relative flex items-center w-full bg-white rounded-full border border-lavender-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 shadow-sm transition-all"
      >
        <Search className="w-4 h-4 sm:w-5 sm:h-5 text-plum-900/50 ml-4 flex-shrink-0" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          autoFocus={autoFocus}
          value={query}
          onFocus={() => {
            if (showSuggestions && query.trim()) setIsOpen(true);
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search bouquets and hampers"
          className="w-full min-h-[44px] bg-transparent px-3 py-2.5 text-sm sm:text-base text-plum-950 placeholder:text-plum-900/40 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-plum-900/50 hover:text-plum-950 rounded-full transition-colors mr-1"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="submit"
          aria-label="Submit search"
          className="min-h-[38px] px-4 sm:px-5 mr-1 bg-plum-950 hover:bg-primary text-white text-xs font-bold tracking-wider uppercase rounded-full transition-colors flex-shrink-0"
        >
          Search
        </button>
      </form>

      {/* Live Suggestions Dropdown */}
      {showSuggestions && isOpen && debouncedQuery.trim().length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-2xl border border-lavender-100 overflow-hidden z-50"
        >
          {suggestions.length === 0 ? (
            <div className="p-5 text-center">
              <p className="text-sm font-medium text-plum-900/70">
                No products matching &ldquo;{debouncedQuery.trim()}&rdquo;
              </p>
              <button
                type="button"
                onClick={() => submitQuery('')}
                className="mt-2 text-xs font-bold text-primary hover:underline uppercase tracking-wider"
              >
                Browse All Products
              </button>
            </div>
          ) : (
            <>
              <div className="px-4 py-2 bg-lavender-50/70 border-b border-lavender-100 flex items-center justify-between text-[11px] font-bold tracking-wider text-plum-900/60 uppercase">
                <span>{matchedProducts.length} {matchedProducts.length === 1 ? 'Result' : 'Results'} Found</span>
                <button
                  type="button"
                  onClick={() => submitQuery(debouncedQuery)}
                  className="text-primary hover:text-plum-950 flex items-center gap-1"
                >
                  View all <ArrowRight className="w-3 h-3" />
                </button>
              </div>
              <div className="divide-y divide-lavender-50 max-h-[340px] overflow-y-auto">
                {suggestions.map((product, index) => {
                  const thumb =
                    product.product_images?.find((img) => img.is_primary)?.image_url ||
                    product.product_images?.[0]?.image_url ||
                    '/logo.png';
                  const catName = product.category_id ? categoryMap.get(product.category_id) : undefined;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      role="option"
                      aria-selected={activeIndex === index}
                      onClick={() => {
                        setIsOpen(false);
                        navigate(`/product/${product.id}`);
                      }}
                      className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                        activeIndex === index ? 'bg-lavender-50' : 'hover:bg-lavender-50/60'
                      }`}
                    >
                      <img
                        src={thumb}
                        alt={product.name}
                        className="w-11 h-11 rounded-xl object-cover border border-lavender-100 flex-shrink-0 bg-lavender-50"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-plum-950 truncate">{product.name}</p>
                        {catName && (
                          <p className="text-[11px] text-plum-900/50 truncate">{catName}</p>
                        )}
                      </div>
                      <span className="text-sm font-bold text-plum-950 flex-shrink-0">
                        ₹{product.price.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

