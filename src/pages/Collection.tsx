import { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import ProductGrid from '../components/product/ProductGrid';
import { fetchAllProducts, fetchAllCategories, subscribeCatalogUpdates } from '../lib/catalog';
import { getCached } from '../lib/cache';
import { resolveCategoryBySlugOrId } from '../lib/categories';
import { useSEO } from '../hooks/useSEO';
import type { Product, Category } from '../types';

const CATEGORY_ICONS: Record<string, string> = {
  'chocolate-bouquets': '🍫',
  'flower-bouquets': '🌸',
  'mens-hampers': '🎁',
  'womens-hampers': '🎀',
  'polaroid-photo-bouquet': '📸',
  'theme-bouquets': '👑',
  'festive-finds': '✨',
  'cards-letters': '💌',
};

export default function Collection() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const [category, setCategory] = useState<Category | null>(() => {
    const cachedCats = getCached<Category[]>('all_categories');
    return cachedCats ? resolveCategoryBySlugOrId(cachedCats, categoryId) : null;
  });
  const [allCategoriesList, setAllCategoriesList] = useState<Category[]>(
    () => getCached<Category[]>('all_categories') || []
  );
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notFoundCategory, setNotFoundCategory] = useState(false);

  const [sortBy, setSortBy] = useState('featured');
  const [activeSection, setActiveSection] = useState<'all' | 'chocolate' | 'mens' | 'womens'>('all');
  const [activeFlowerSection, setActiveFlowerSection] = useState<'all' | 'artificial' | 'fresh'>('all');

  // Sub-sections for Chocolate Bouquets category
  const [chocolateBouquets, setChocolateBouquets] = useState<Product[]>([]);
  const [mensBouquets, setMensBouquets] = useState<Product[]>([]);
  const [womensBouquets, setWomensBouquets] = useState<Product[]>([]);

  // Sub-sections for Flower Bouquets category
  const [artificialFlowers, setArtificialFlowers] = useState<Product[]>([]);
  const [freshFlowers, setFreshFlowers] = useState<Product[]>([]);

  const isChocolateBouquets = categoryId === 'chocolate-bouquets';
  const isFlowerBouquets = categoryId === 'flower-bouquets';

  const collectionTitle =
    category?.name ||
    (categoryId ? categoryId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Collection');

  useSEO({
    title: `${collectionTitle} | The Chocolate Bouquet`,
    description: `Shop handcrafted ${collectionTitle.toLowerCase()}, custom chocolate bouquets, flower bouquets, and luxury gift hampers with Pan-India delivery.`,
    keywords: `${collectionTitle.toLowerCase()}, the chocolate bouquet, chocolate bouquets, bouquets, custom bouquets, gift hampers india`,
    canonicalPath: categoryId ? `/collection/${categoryId}` : '/shop',
  });

  const sortOptions = [
    { id: 'featured', label: 'Featured' },
    { id: 'price-asc', label: 'Price: Low to High' },
    { id: 'price-desc', label: 'Price: High to Low' },
  ];

  const loadCollection = useCallback(
    async (forceRefresh = false) => {
      if (!categoryId) return;

      try {
        const [allCategories, allProds] = await Promise.all([
          fetchAllCategories({ forceRefresh }),
          fetchAllProducts({ forceRefresh }),
        ]);

        setErrorMsg(null);
        setNotFoundCategory(false);
        setAllCategoriesList(allCategories);

        if (isChocolateBouquets) {
          const chocCat = resolveCategoryBySlugOrId(allCategories, 'chocolate-bouquets');
          const mensCat = resolveCategoryBySlugOrId(allCategories, 'mens-hampers');
          const womensCat = resolveCategoryBySlugOrId(allCategories, 'womens-hampers');

          setCategory(chocCat || { id: 'choc', name: 'Chocolate Bouquets', slug: 'chocolate-bouquets' });

          const isWomen = (p: Product) => {
            const text = `${p.name} ${p.description || ''}`.toLowerCase();
            return (
              (womensCat && p.category_id === womensCat.id) ||
              /\bwomen\b|\bwomens\b|\bwomen's\b|\bspa day\b|\bpamper\b|\bfor her\b/i.test(text)
            );
          };

          const isMen = (p: Product) => {
            if (isWomen(p)) return false;
            const text = `${p.name} ${p.description || ''}`.toLowerCase();
            return (
              (mensCat && p.category_id === mensCat.id) ||
              /\bmen\b|\bmens\b|\bmen's\b|\bfor him\b|\bgentleman\b/i.test(text)
            );
          };

          const dbChoc = chocCat ? allProds.filter((p) => p.category_id === chocCat.id) : [];
          setChocolateBouquets(dbChoc);

          const dbMen = allProds.filter((p) => isMen(p));
          setMensBouquets(dbMen);

          const dbWomen = allProds.filter((p) => isWomen(p));
          setWomensBouquets(dbWomen);
        } else if (isFlowerBouquets) {
          const flowerCat = resolveCategoryBySlugOrId(allCategories, 'flower-bouquets');
          setCategory(flowerCat || { id: 'flower', name: 'Flower Bouquets', slug: 'flower-bouquets' });

          const flowerDbProds = flowerCat ? allProds.filter((p) => p.category_id === flowerCat.id) : [];
          const isArtificial = (p: Product) => {
            const text = `${p.name} ${p.description || ''}`.toLowerCase();
            return /\bartificial\b|\bsilk\b|\bforever\b|\bpreserved\b|\bdried\b|\bfaux\b|\bribbon\b/i.test(text);
          };

          setArtificialFlowers(flowerDbProds.filter(isArtificial));
          setFreshFlowers(flowerDbProds.filter((p) => !isArtificial(p)));
        } else {
          // Exact category resolution (slug, ID, or explicit legacy slug alias — never substring match)
          const activeCat = resolveCategoryBySlugOrId(allCategories, categoryId);

          if (activeCat) {
            setCategory(activeCat);
            setProducts(allProds.filter((p) => p.category_id === activeCat.id));
          } else {
            setCategory(null);
            setProducts([]);
            setNotFoundCategory(true);
          }
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load this collection.');
      } finally {
        setLoading(false);
      }
    },
    [categoryId, isChocolateBouquets, isFlowerBouquets]
  );

  useEffect(() => {
    let active = true;
    async function init() {
      if (!active) return;
      await loadCollection(false);
    }
    void init();

    const unsubscribe = subscribeCatalogUpdates(() => {
      void loadCollection(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadCollection]);

  const title = category?.name || categoryId?.replace(/-/g, ' ');

  const sortProducts = (list: Product[]) => {
    return [...list].sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      return 0;
    });
  };

  const scrollToSection = (id: string, sectionKey: string) => {
    if (isChocolateBouquets) {
      setActiveSection(sectionKey as 'all' | 'chocolate' | 'mens' | 'womens');
    } else if (isFlowerBouquets) {
      setActiveFlowerSection(sectionKey as 'all' | 'artificial' | 'fresh');
    }
    const element = document.getElementById(id);
    if (element) {
      const yOffset = -90;
      const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  return (
    <div className="flex flex-col w-full">
      {/* Collection Hero */}
      <section className="bg-lavender-50/50 pt-8 pb-6 md:pt-10 md:pb-8 border-b border-lavender-100 w-full">
        <div className="w-full px-4 sm:px-8 md:px-12 lg:px-16 text-center">
          <h1 className="font-serif text-3xl md:text-5xl text-plum-950 mb-3 capitalize">
            {notFoundCategory ? 'Category Not Found' : title}
          </h1>
          <p className="text-plum-900/70 max-w-3xl mx-auto text-base md:text-lg">
            {notFoundCategory
              ? 'We could not find that collection. Browse our available categories below.'
              : isChocolateBouquets
              ? "Discover our handcrafted chocolate bouquet collection, featuring signature cocoa arrangements, men's bouquets, and women's bouquets."
              : isFlowerBouquets
              ? 'Discover our exquisite flower collection, featuring everlasting artificial arrangements and fragrant fresh floral bouquets.'
              : `Explore our curated selection of ${title?.toLowerCase()} crafted with love and attention to detail.`}
          </p>

          {/* Horizontal Category Switcher Bar */}
          {allCategoriesList.length > 0 && (
            <div className="w-full mt-6 flex justify-center">
              <div className="flex items-center gap-2 overflow-x-auto max-w-5xl py-1 px-1 hide-scrollbar">
                {allCategoriesList.map((cat) => {
                  const isActive = category?.id === cat.id || categoryId === cat.slug;
                  return (
                    <Link
                      key={cat.id}
                      to={`/collection/${cat.slug}`}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-plum-950 text-white shadow-sm ring-2 ring-plum-950/20'
                          : 'bg-white/80 hover:bg-white text-plum-900/80 hover:text-plum-950 border border-lavender-200/60 shadow-xs'
                      }`}
                    >
                      <span>{CATEGORY_ICONS[cat.slug] || '✨'}</span>
                      <span>{cat.name}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main Layout Container with Left Sidebar & Products */}
      <section className="pt-6 pb-16 md:pb-24 px-4 sm:px-6 md:px-10 lg:px-12 w-full">
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-12 w-full items-start">
          {/* Left Sidebar */}
          <aside className="w-full lg:w-64 xl:w-72 lg:sticky lg:top-24 flex-shrink-0 z-30 transform-gpu">
            <div className="bg-white/95 p-4 sm:p-5 rounded-2xl border border-lavender-100/80 shadow-sm flex flex-col gap-5">
              <div>
                <h3 className="text-xs font-bold tracking-widest text-plum-900/50 uppercase mb-3">
                  {isChocolateBouquets ? 'Browse Bouquets' : isFlowerBouquets ? 'Browse Flowers' : 'Categories'}
                </h3>

                {isChocolateBouquets ? (
                  <div className="flex flex-row lg:flex-col gap-2 overflow-x-auto lg:overflow-visible hide-scrollbar pb-1 lg:pb-0">
                    <button
                      onClick={() => scrollToSection('chocolate-bouquets-section', 'all')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeSection === 'all'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      All Bouquets
                    </button>
                    <button
                      onClick={() => scrollToSection('chocolate-bouquets-section', 'chocolate')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeSection === 'chocolate'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      Chocolate Bouquets
                    </button>
                    <button
                      onClick={() => scrollToSection('mens-bouquets-section', 'mens')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeSection === 'mens'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      Men's Bouquets
                    </button>
                    <button
                      onClick={() => scrollToSection('womens-bouquets-section', 'womens')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeSection === 'womens'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      Women's Bouquets
                    </button>

                    <div className="mt-2 pt-3 border-t border-lavender-100 flex flex-row lg:flex-col gap-1.5 flex-shrink-0">
                      <span className="text-[10px] font-bold tracking-widest text-plum-900/40 uppercase mb-1 hidden lg:block">
                        Gift Hampers
                      </span>
                      <Link
                        to="/collection/mens-hampers"
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-plum-900/80 bg-lavender-50/50 hover:bg-lavender-100/70 hover:text-plum-950 transition-all flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>🎁</span> Men's Hampers
                      </Link>
                      <Link
                        to="/collection/womens-hampers"
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-plum-900/80 bg-lavender-50/50 hover:bg-lavender-100/70 hover:text-plum-950 transition-all flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>🎀</span> Women's Hampers
                      </Link>
                    </div>
                  </div>
                ) : isFlowerBouquets ? (
                  <div className="flex flex-row lg:flex-col gap-2 overflow-x-auto lg:overflow-visible hide-scrollbar pb-1 lg:pb-0">
                    <button
                      onClick={() => scrollToSection('artificial-flowers-section', 'all')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeFlowerSection === 'all'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      All Flowers
                    </button>
                    <button
                      onClick={() => scrollToSection('artificial-flowers-section', 'artificial')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeFlowerSection === 'artificial'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      Artificial Flowers
                    </button>
                    <button
                      onClick={() => scrollToSection('fresh-flowers-section', 'fresh')}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink ${
                        activeFlowerSection === 'fresh'
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      Fresh Flowers
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible hide-scrollbar pb-1 lg:pb-0">
                    {allCategoriesList.map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/collection/${cat.slug}`}
                        className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink block ${
                          category?.id === cat.id
                            ? 'bg-plum-950 text-white shadow-sm'
                            : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                        }`}
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Sort Buttons */}
              <div className="pt-4 border-t border-lavender-100">
                <label className="text-xs font-bold tracking-widest text-plum-900/50 uppercase block mb-3">
                  Sort By
                </label>
                <div className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible hide-scrollbar pb-1 lg:pb-0">
                  {sortOptions.map((option) => (
                    <button
                      key={option.id}
                      onClick={() => setSortBy(option.id)}
                      className={`px-4 py-2.5 rounded-xl text-xs font-bold tracking-wider uppercase transition-all text-left flex-shrink-0 lg:flex-shrink flex items-center justify-between ${
                        sortBy === option.id
                          ? 'bg-plum-950 text-white shadow-sm'
                          : 'bg-lavender-50/70 text-plum-900/70 hover:bg-lavender-100 hover:text-plum-950'
                      }`}
                    >
                      <span>{option.label}</span>
                      {sortBy === option.id && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white hidden lg:inline-block"></span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Right Side: Products Display */}
          <div className="flex-1 min-w-0 w-full">
            {errorMsg ? (
              <div className="p-10 bg-white rounded-2xl border border-rose-200 text-center">
                <p className="text-rose-700 font-semibold mb-4">{errorMsg}</p>
                <button
                  onClick={() => {
                    setLoading(true);
                    void loadCollection(true);
                  }}
                  className="px-6 py-2.5 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
                >
                  Retry
                </button>
              </div>
            ) : notFoundCategory ? (
              <div className="p-12 bg-white rounded-2xl border border-lavender-100 text-center">
                <p className="text-plum-900/70 font-medium mb-6">
                  This category doesn&apos;t exist or may have been renamed.
                </p>
                <Link
                  to="/shop"
                  className="inline-block px-8 py-3 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
                >
                  Browse All Products
                </Link>
              </div>
            ) : isChocolateBouquets ? (
              loading ? (
                <div className="py-20 text-center text-plum-900/60 font-medium">Loading bouquet collections...</div>
              ) : (
                <div className="flex flex-col gap-8 md:gap-12 w-full">
                  <div id="chocolate-bouquets-section" className="scroll-mt-32 w-full">
                    <div className="text-center mb-5 pb-3 border-b border-lavender-100">
                      <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide">
                        Chocolate Bouquets
                      </h2>
                    </div>
                    <ProductGrid products={sortProducts(chocolateBouquets)} size="large" />
                  </div>

                  <div id="mens-bouquets-section" className="scroll-mt-32 w-full">
                    <div className="text-center mb-5 pb-3 border-b border-lavender-100">
                      <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide">
                        Men&apos;s Bouquets
                      </h2>
                    </div>
                    <ProductGrid products={sortProducts(mensBouquets)} size="large" />
                  </div>

                  <div id="womens-bouquets-section" className="scroll-mt-32 w-full">
                    <div className="text-center mb-5 pb-3 border-b border-lavender-100">
                      <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide">
                        Women&apos;s Bouquets
                      </h2>
                    </div>
                    <ProductGrid products={sortProducts(womensBouquets)} size="large" />
                  </div>
                </div>
              )
            ) : isFlowerBouquets ? (
              loading ? (
                <div className="py-20 text-center text-plum-900/60 font-medium">Loading flower collections...</div>
              ) : (
                <div className="flex flex-col gap-8 md:gap-12 w-full">
                  <div id="artificial-flowers-section" className="scroll-mt-32 w-full">
                    <div className="text-center mb-5 pb-3 border-b border-lavender-100">
                      <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide">
                        Artificial Flowers
                      </h2>
                    </div>
                    <ProductGrid products={sortProducts(artificialFlowers)} size="large" />
                  </div>

                  <div id="fresh-flowers-section" className="scroll-mt-32 w-full">
                    <div className="text-center mb-5 pb-3 border-b border-lavender-100">
                      <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide">
                        Fresh Flowers
                      </h2>
                    </div>
                    <ProductGrid products={sortProducts(freshFlowers)} size="large" />
                  </div>
                </div>
              )
            ) : (
              <div className="w-full">
                <div className="text-center mb-8 pb-4 border-b border-lavender-100">
                  <h2 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-plum-950 tracking-wide capitalize">
                    {title}
                  </h2>
                </div>

                {loading ? (
                  <div className="py-20 text-center text-plum-900/60 font-medium">Loading products...</div>
                ) : products.length === 0 ? (
                  <div className="p-12 bg-white rounded-2xl border border-lavender-100 text-center">
                    <p className="text-plum-900/60 font-medium mb-4">No products in this category yet.</p>
                    <Link
                      to="/shop"
                      className="inline-block px-6 py-2.5 bg-plum-950 text-white text-xs font-bold uppercase tracking-wider rounded-full hover:bg-primary transition-colors"
                    >
                      Explore All Products
                    </Link>
                  </div>
                ) : (
                  <ProductGrid products={sortProducts(products)} size="large" />
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
