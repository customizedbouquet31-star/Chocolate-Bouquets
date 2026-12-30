import { useState, useEffect, useMemo } from 'react';
import { supabase, isSupabaseConfigured, supabaseConfigError } from '../../lib/supabase';
import { invalidateCatalogCache } from '../../lib/cache';
import { matchesProductSearch } from '../../lib/categories';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Search,
  Star,
  ExternalLink,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import type { ProductImage } from '../../types';

interface AdminProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  original_price: number | null;
  category_id: string | null;
  is_new: boolean;
  is_bestseller: boolean;
  is_customizable: boolean;
  created_at?: string;
  product_images?: ProductImage[];
}

interface AdminCategory {
  id: string;
  name: string;
}

interface SaveStatus {
  type: 'success' | 'warning' | 'error';
  message: string;
  productId?: string;
}

async function verifyPublicProductVisibility(productId: string): Promise<boolean> {
  const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return false;

  try {
    const resp = await fetch(`${url}/rest/v1/products?id=eq.${encodeURIComponent(productId)}&select=id`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    });
    if (!resp.ok) return false;
    const rows = (await resp.json()) as Array<{ id: string }>;
    return Array.isArray(rows) && rows.some((r) => r.id === productId);
  } catch {
    return false;
  }
}

export default function Products() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Admin search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState<string>('all');

  // Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [existingImages, setExistingImages] = useState<ProductImage[]>([]);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    original_price: '',
    category_id: '',
    is_new: false,
    is_bestseller: false,
    is_customizable: true,
  });
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [newPrimaryIndex, setNewPrimaryIndex] = useState<number>(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus | null>(null);

  const refreshData = async () => {
    const [productsRes, categoriesRes] = await Promise.all([
      supabase
        .from('products')
        .select('*, product_images(id, product_id, image_url, is_primary)')
        .order('created_at', { ascending: false }),
      supabase.from('categories').select('id, name').order('name'),
    ]);

    if (productsRes.data) setProducts(productsRes.data as AdminProduct[]);
    if (categoriesRes.data) setCategories(categoriesRes.data as AdminCategory[]);
  };

  useEffect(() => {
    async function loadInitialData() {
      if (!isSupabaseConfigured) {
        setSaveStatus({
          type: 'error',
          message: supabaseConfigError || 'Database connection failed: missing Supabase configuration.',
        });
        setLoading(false);
        return;
      }
      await refreshData();
      setLoading(false);
    }
    void loadInitialData();
  }, []);

  const categoryMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [categories]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (filterCategoryId !== 'all') {
        if (filterCategoryId === 'uncategorized' && p.category_id !== null) return false;
        if (filterCategoryId !== 'uncategorized' && p.category_id !== filterCategoryId) return false;
      }
      if (searchQuery.trim()) {
        const catName = p.category_id ? categoryMap.get(p.category_id) : undefined;
        return matchesProductSearch(p, searchQuery, catName);
      }
      return true;
    });
  }, [products, filterCategoryId, searchQuery, categoryMap]);

  const handleOpenModal = (product?: AdminProduct) => {
    setSaveStatus(null);
    setFailedFiles([]);
    setImageFiles([]);
    setNewPrimaryIndex(0);

    if (product) {
      setEditingId(product.id);
      setExistingImages(product.product_images || []);
      setFormData({
        name: product.name,
        description: product.description || '',
        price: product.price.toString(),
        original_price: product.original_price?.toString() || '',
        category_id: product.category_id || '',
        is_new: product.is_new,
        is_bestseller: product.is_bestseller,
        is_customizable: product.is_customizable,
      });
    } else {
      setEditingId(null);
      setExistingImages([]);
      setFormData({
        name: '',
        description: '',
        price: '',
        original_price: '',
        category_id: categories.length > 0 ? categories[0].id : '',
        is_new: false,
        is_bestseller: false,
        is_customizable: true,
      });
    }
    setShowModal(true);
  };

  const uploadFilesForProduct = async (
    productId: string,
    files: File[],
    hasExistingPrimary: boolean,
    preferredPrimaryIdx: number
  ): Promise<{ uploadedCount: number; failed: File[]; errors: string[] }> => {
    const failed: File[] = [];
    const errors: string[] = [];
    let uploadedCount = 0;

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const fileExt = file.name.split('.').pop() || 'jpg';
      const filePath = `${productId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('product-images')
        .upload(filePath, file);

      if (uploadError) {
        failed.push(file);
        errors.push(`${file.name}: ${uploadError.message}`);
        continue;
      }

      const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(filePath);
      const makePrimary = !hasExistingPrimary && index === preferredPrimaryIdx;

      const { data: imgRows, error: imgDbError } = await supabase
        .from('product_images')
        .insert([
          {
            product_id: productId,
            image_url: urlData.publicUrl,
            is_primary: makePrimary,
          },
        ])
        .select();

      if (imgDbError || !imgRows || imgRows.length === 0) {
        failed.push(file);
        errors.push(`${file.name}: ${imgDbError?.message || 'Failed to link image record'}`);
      } else {
        uploadedCount++;
        setExistingImages((prev) => [...prev, imgRows[0] as ProductImage]);
      }
    }

    return { uploadedCount, failed, errors };
  };

  const handleSetPrimaryExisting = async (imageId: string) => {
    if (!editingId) return;
    const { error: clearErr } = await supabase
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', editingId);

    if (clearErr) {
      setSaveStatus({ type: 'error', message: `Failed to update primary image: ${clearErr.message}` });
      return;
    }

    const { error: setErr } = await supabase
      .from('product_images')
      .update({ is_primary: true })
      .eq('id', imageId);

    if (setErr) {
      setSaveStatus({ type: 'error', message: `Failed to set primary image: ${setErr.message}` });
      return;
    }

    setExistingImages((prev) =>
      prev.map((img) => ({ ...img, is_primary: img.id === imageId }))
    );
    invalidateCatalogCache();
    await refreshData();
  };

  const handleDeleteExistingImage = async (imageId: string) => {
    if (!confirm('Remove this image from the product?')) return;
    const { error } = await supabase.from('product_images').delete().eq('id', imageId);
    if (error) {
      setSaveStatus({ type: 'error', message: `Failed to remove image: ${error.message}` });
      return;
    }
    setExistingImages((prev) => prev.filter((img) => img.id !== imageId));
    invalidateCatalogCache();
    await refreshData();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploading) return; // Prevent duplicate submissions

    if (!isSupabaseConfigured) {
      setSaveStatus({ type: 'error', message: 'Database connection failed: Supabase not configured.' });
      return;
    }

    const trimmedName = formData.name.trim();
    const parsedPrice = parseFloat(formData.price);
    const parsedOriginalPrice = formData.original_price ? parseFloat(formData.original_price) : null;

    if (!trimmedName) {
      setSaveStatus({ type: 'error', message: 'Product name is required.' });
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setSaveStatus({ type: 'error', message: 'Price must be greater than 0.' });
      return;
    }
    if (parsedOriginalPrice !== null && (Number.isNaN(parsedOriginalPrice) || parsedOriginalPrice < parsedPrice)) {
      setSaveStatus({ type: 'error', message: 'Original price must be greater than or equal to current price.' });
      return;
    }
    if (formData.category_id) {
      const catExists = categories.some((c) => c.id === formData.category_id);
      if (!catExists) {
        setSaveStatus({ type: 'error', message: 'Category unavailable. Please select a valid category.' });
        return;
      }
    }

    setUploading(true);
    setSaveStatus(null);

    const productData = {
      name: trimmedName,
      description: formData.description.trim(),
      price: parsedPrice,
      original_price: parsedOriginalPrice,
      category_id: formData.category_id || null,
      is_new: formData.is_new,
      is_bestseller: formData.is_bestseller,
      is_customizable: formData.is_customizable,
    };

    try {
      let productId = editingId;

      if (editingId) {
        const { data, error } = await supabase
          .from('products')
          .update(productData)
          .eq('id', editingId)
          .select();

        if (error) {
          setSaveStatus({ type: 'error', message: `Database error: ${error.message}` });
          return;
        }
        if (!data || data.length === 0) {
          setSaveStatus({
            type: 'error',
            message: 'Update affected 0 rows. Check your admin permissions or product existence.',
          });
          return;
        }
        productId = data[0].id;
      } else {
        const { data, error } = await supabase.from('products').insert([productData]).select();
        if (error) {
          setSaveStatus({ type: 'error', message: `Database error: ${error.message}` });
          return;
        }
        if (!data || data.length === 0 || !data[0]?.id) {
          setSaveStatus({
            type: 'error',
            message: 'Product insert returned no ID. Check database RLS policies.',
          });
          return;
        }
        productId = data[0].id;
        // Switch modal into edit mode for this newly created ID so retries never duplicate the product
        setEditingId(productId);
      }

      const filesToUpload = imageFiles;
      let uploadFailed: File[] = [];
      let uploadErrors: string[] = [];

      if (filesToUpload.length > 0 && productId) {
        const hasPrimary = existingImages.some((img) => img.is_primary);
        const result = await uploadFilesForProduct(productId, filesToUpload, hasPrimary, newPrimaryIndex);
        uploadFailed = result.failed;
        uploadErrors = result.errors;
        setImageFiles([]);
        setFailedFiles(uploadFailed);
      }

      invalidateCatalogCache();
      await refreshData();

      if (!productId) return;

      const isVisiblePublicly = await verifyPublicProductVisibility(productId);

      if (uploadFailed.length > 0) {
        setSaveStatus({
          type: 'warning',
          productId,
          message: `Product saved, but ${uploadFailed.length} image(s) failed to upload (${uploadErrors.join('; ')}). Retry below without creating a duplicate.`,
        });
      } else if (!isVisiblePublicly) {
        setSaveStatus({
          type: 'warning',
          productId,
          message: 'Product saved, but public visibility verification failed. Check RLS SELECT policies on products.',
        });
      } else {
        setSaveStatus({
          type: 'success',
          productId,
          message: 'Product saved and verified visible in store.',
        });
      }
    } catch (err) {
      setSaveStatus({
        type: 'error',
        message: err instanceof Error ? `Database connection failed: ${err.message}` : 'Database connection failed.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleRetryFailedUploads = async () => {
    if (!editingId || failedFiles.length === 0 || uploading) return;
    setUploading(true);
    try {
      const hasPrimary = existingImages.some((img) => img.is_primary);
      const result = await uploadFilesForProduct(editingId, failedFiles, hasPrimary, 0);
      setFailedFiles(result.failed);
      invalidateCatalogCache();
      await refreshData();

      const isVisiblePublicly = await verifyPublicProductVisibility(editingId);

      if (result.failed.length > 0) {
        setSaveStatus({
          type: 'warning',
          productId: editingId,
          message: `${result.uploadedCount} uploaded, ${result.failed.length} still failed (${result.errors.join('; ')}).`,
        });
      } else if (!isVisiblePublicly) {
        setSaveStatus({
          type: 'warning',
          productId: editingId,
          message: 'All images uploaded, but public visibility verification failed.',
        });
      } else {
        setSaveStatus({
          type: 'success',
          productId: editingId,
          message: 'All failed images recovered! Product saved and visible in store.',
        });
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) return;
    const { data, error } = await supabase.from('products').delete().eq('id', id).select();
    if (error) {
      alert(`Delete failed: ${error.message}`);
    } else if (!data || data.length === 0) {
      alert('Delete affected 0 rows. Check your admin permissions.');
    } else {
      setProducts(products.filter((p) => p.id !== id));
      invalidateCatalogCache();
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-serif font-bold text-plum-950">Products</h1>
          <p className="text-sm text-plum-900/60 mt-1">
            {products.length} total product{products.length === 1 ? '' : 's'} in database
          </p>
        </div>
        <button
          onClick={() => handleOpenModal()}
          className="px-6 py-2.5 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-colors flex items-center gap-2"
        >
          <Plus className="w-5 h-5" /> Add Product
        </button>
      </div>

      {/* Admin Search & Category Filter */}
      <div className="bg-white p-4 rounded-2xl shadow-sm border border-lavender-100 mb-6 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-plum-900/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name, code (e.g. VV 800), or description..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-plum-900/40 hover:text-plum-950"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <select
          value={filterCategoryId}
          onChange={(e) => setFilterCategoryId(e.target.value)}
          className="px-4 py-2.5 rounded-xl border border-lavender-200 bg-white text-sm font-medium text-plum-950 focus:outline-none focus:border-primary"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="uncategorized">Uncategorized</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-lavender-100 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-plum-900/60">Loading products...</div>
        ) : filteredProducts.length === 0 ? (
          <div className="p-8 text-center text-plum-900/60">No matching products found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-lavender-50/50 border-b border-lavender-100 text-sm">
                <tr>
                  <th className="px-6 py-4 font-bold text-plum-950">Product</th>
                  <th className="px-6 py-4 font-bold text-plum-950">Price</th>
                  <th className="px-6 py-4 font-bold text-plum-950">Category</th>
                  <th className="px-6 py-4 font-bold text-plum-950">Badges</th>
                  <th className="px-6 py-4 font-bold text-plum-950 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-lavender-100">
                {filteredProducts.map((product) => {
                  const categoryName = product.category_id
                    ? categoryMap.get(product.category_id) || 'Unknown Category'
                    : 'Uncategorized';
                  const thumb =
                    product.product_images?.find((img) => img.is_primary)?.image_url ||
                    product.product_images?.[0]?.image_url ||
                    '/logo.png';
                  const imgCount = product.product_images?.length || 0;

                  return (
                    <tr key={product.id} className="hover:bg-lavender-50/30 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={thumb}
                            alt={product.name}
                            className="w-11 h-11 rounded-lg object-cover border border-lavender-100 bg-lavender-50 flex-shrink-0"
                          />
                          <div>
                            <p className="font-medium text-plum-950">{product.name}</p>
                            {imgCount === 0 && (
                              <span className="text-[11px] font-semibold text-amber-600">No image attached</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-plum-900">₹{product.price}</td>
                      <td className="px-6 py-4 text-plum-900/70 text-sm">{categoryName}</td>
                      <td className="px-6 py-4">
                        <div className="flex gap-2">
                          {product.is_new && (
                            <span className="px-2 py-1 bg-blue-100 text-blue-700 text-xs rounded font-medium">New</span>
                          )}
                          {product.is_bestseller && (
                            <span className="px-2 py-1 bg-yellow-100 text-yellow-700 text-xs rounded font-medium">Best</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                        <a
                          href={`/product/${product.id}`}
                          target="_blank"
                          rel="noreferrer"
                          title="View in Store"
                          className="p-2 text-plum-900/60 hover:text-primary hover:bg-lavender-50 rounded-lg inline-block"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                        <button
                          onClick={() => handleOpenModal(product)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg inline-block"
                          title="Edit product"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(product.id)}
                          className="p-2 text-red-500 hover:bg-red-50 rounded-lg inline-block"
                          title="Delete product"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto">
            <div className="p-6 border-b border-lavender-100 flex justify-between items-center sticky top-0 bg-white/95 backdrop-blur z-10">
              <h2 className="text-xl font-bold text-plum-950">{editingId ? 'Edit Product' : 'Add New Product'}</h2>
              <button onClick={() => setShowModal(false)} className="p-2 hover:bg-lavender-50 rounded-full">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {saveStatus && (
                <div
                  className={`p-4 rounded-2xl border text-sm flex flex-col gap-3 ${
                    saveStatus.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : saveStatus.type === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {saveStatus.type === 'success' ? (
                      <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    )}
                    <p className="font-medium">{saveStatus.message}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 pl-7">
                    {failedFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={handleRetryFailedUploads}
                        disabled={uploading}
                        className="px-4 py-1.5 bg-amber-600 text-white text-xs font-bold rounded-lg hover:bg-amber-700 inline-flex items-center gap-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Retry Failed Images ({failedFiles.length})
                      </button>
                    )}
                    {saveStatus.productId && (
                      <a
                        href={`/product/${saveStatus.productId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-4 py-1.5 bg-plum-950 text-white text-xs font-bold rounded-lg hover:bg-primary inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        View Product
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-plum-950 mb-2">Product Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-plum-950 mb-2">Price (₹)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={formData.price}
                    onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-plum-950 mb-2">Original Price (₹) (Optional)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formData.original_price}
                    onChange={(e) => setFormData({ ...formData, original_price: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-plum-950 mb-2">Category</label>
                  <select
                    required
                    value={formData.category_id}
                    onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary bg-white"
                  >
                    <option value="" disabled>
                      Select a category
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-plum-950 mb-2">Description</label>
                  <textarea
                    rows={4}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-lavender-200 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  ></textarea>
                </div>

                {/* Existing Images Gallery */}
                {existingImages.length > 0 && (
                  <div className="md:col-span-2 bg-white p-4 rounded-xl border border-lavender-200">
                    <label className="block text-sm font-bold text-plum-950 mb-3">
                      Existing Images ({existingImages.length})
                    </label>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                      {existingImages.map((img) => (
                        <div
                          key={img.id}
                          className={`relative rounded-xl overflow-hidden border-2 aspect-square bg-lavender-50 ${
                            img.is_primary ? 'border-primary' : 'border-lavender-100'
                          }`}
                        >
                          <img src={img.image_url} alt="Product" className="w-full h-full object-cover" />
                          <div className="absolute inset-x-0 bottom-0 p-1.5 bg-black/60 flex items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => void handleSetPrimaryExisting(img.id)}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 ${
                                img.is_primary ? 'bg-primary text-white' : 'bg-white/90 text-plum-950'
                              }`}
                            >
                              <Star className="w-3 h-3" />
                              {img.is_primary ? 'Primary' : 'Make Primary'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteExistingImage(img.id)}
                              className="p-1 bg-red-500 text-white rounded hover:bg-red-600"
                              title="Remove image"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="md:col-span-2 bg-lavender-50 p-4 rounded-xl border border-lavender-100 flex flex-col gap-3">
                  <label className="block text-sm font-bold text-plum-950">
                    {existingImages.length > 0 ? 'Add More / Replacement Images' : 'Product Images'}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      setImageFiles(files);
                      setNewPrimaryIndex(0);
                    }}
                    className="text-sm file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-white hover:file:bg-primary-hover"
                  />
                  {imageFiles.length > 0 && !existingImages.some((i) => i.is_primary) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {imageFiles.map((f, idx) => (
                        <button
                          key={`${f.name}-${idx}`}
                          type="button"
                          onClick={() => setNewPrimaryIndex(idx)}
                          className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                            newPrimaryIndex === idx
                              ? 'bg-primary text-white border-primary'
                              : 'bg-white text-plum-950 border-lavender-200'
                          }`}
                        >
                          {newPrimaryIndex === idx ? '★ Primary: ' : ''}
                          {f.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-plum-900/60">
                    Select one or more images. If any upload fails, you can retry failed uploads without creating duplicate products.
                  </p>
                </div>

                <div className="md:col-span-2 flex flex-wrap gap-6 pt-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.is_new}
                      onChange={(e) => setFormData({ ...formData, is_new: e.target.checked })}
                      className="rounded text-primary focus:ring-primary w-4 h-4 border-lavender-300"
                    />
                    <span className="text-sm font-medium text-plum-950">New Arrival</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.is_bestseller}
                      onChange={(e) => setFormData({ ...formData, is_bestseller: e.target.checked })}
                      className="rounded text-primary focus:ring-primary w-4 h-4 border-lavender-300"
                    />
                    <span className="text-sm font-medium text-plum-950">Bestseller</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.is_customizable}
                      onChange={(e) => setFormData({ ...formData, is_customizable: e.target.checked })}
                      className="rounded text-primary focus:ring-primary w-4 h-4 border-lavender-300"
                    />
                    <span className="text-sm font-medium text-plum-950">Customizable</span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-lavender-100 flex justify-end gap-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-6 py-2.5 rounded-xl font-bold text-plum-900 hover:bg-lavender-50 transition-colors"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-8 py-2.5 bg-primary text-white font-bold rounded-xl hover:bg-primary-hover transition-colors disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {uploading ? 'Saving...' : editingId ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
