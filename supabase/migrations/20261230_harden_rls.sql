-- Versioned, Non-Destructive Security & Schema Migration
-- Project: The Chocolate Bouquet (oibktybjnjxndffxzrqb)
-- IMPORTANT: Review before running in production. Assign `app_metadata.role = 'admin'`
-- to your admin user(s) in Supabase Auth before applying restrictive RLS policies.

-- 1. Add category cover image column (non-destructive)
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS image_url text;

-- 2. Trusted server-managed admin check helper
-- Uses `app_metadata` (only modifiable via service_role / Supabase Dashboard), NOT `user_metadata`.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin',
    false
  );
$$;

-- 3. Harden Categories write policies
DROP POLICY IF EXISTS "Admins can insert categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can update categories" ON public.categories;
DROP POLICY IF EXISTS "Admins can delete categories" ON public.categories;

CREATE POLICY "Admins can insert categories" ON public.categories
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update categories" ON public.categories
  FOR UPDATE USING (public.is_admin());
CREATE POLICY "Admins can delete categories" ON public.categories
  FOR DELETE USING (public.is_admin());

-- 4. Harden Products & Product Images write policies
DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
DROP POLICY IF EXISTS "Admins can update products" ON public.products;
DROP POLICY IF EXISTS "Admins can delete products" ON public.products;

CREATE POLICY "Admins can insert products" ON public.products
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update products" ON public.products
  FOR UPDATE USING (public.is_admin());
CREATE POLICY "Admins can delete products" ON public.products
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert product images" ON public.product_images;
DROP POLICY IF EXISTS "Admins can update product images" ON public.product_images;
DROP POLICY IF EXISTS "Admins can delete product images" ON public.product_images;

CREATE POLICY "Admins can insert product images" ON public.product_images
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update product images" ON public.product_images
  FOR UPDATE USING (public.is_admin());
CREATE POLICY "Admins can delete product images" ON public.product_images
  FOR DELETE USING (public.is_admin());

-- 5. Harden Reels write policies
DROP POLICY IF EXISTS "Admins can insert reels" ON public.reels;
DROP POLICY IF EXISTS "Admins can update reels" ON public.reels;
DROP POLICY IF EXISTS "Admins can delete reels" ON public.reels;

CREATE POLICY "Admins can insert reels" ON public.reels
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "Admins can update reels" ON public.reels
  FOR UPDATE USING (public.is_admin());
CREATE POLICY "Admins can delete reels" ON public.reels
  FOR DELETE USING (public.is_admin());

-- 6. Harden Orders & Order Items privacy (customers see only their own orders; admins see all)
DROP POLICY IF EXISTS "Admins can view orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;
DROP POLICY IF EXISTS "Customers can view own orders" ON public.orders;

CREATE POLICY "Admins can view orders" ON public.orders
  FOR SELECT USING (public.is_admin());
CREATE POLICY "Customers can view own orders" ON public.orders
  FOR SELECT USING (
    auth.uid() IS NOT NULL
    AND customer_email IS NOT NULL
    AND lower(customer_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );
CREATE POLICY "Admins can update orders" ON public.orders
  FOR UPDATE USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view order items" ON public.order_items;
DROP POLICY IF EXISTS "Customers can view own order items" ON public.order_items;

CREATE POLICY "Admins can view order items" ON public.order_items
  FOR SELECT USING (public.is_admin());
CREATE POLICY "Customers can view own order items" ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id
        AND o.customer_email IS NOT NULL
        AND lower(o.customer_email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

-- 7. Storage Bucket RLS Policies for 'product-images' and 'reels-videos'
-- Public read access; admin-only upload, update, and delete.
DROP POLICY IF EXISTS "Public read product-images" ON storage.objects;
DROP POLICY IF EXISTS "Admins upload product-images" ON storage.objects;
DROP POLICY IF EXISTS "Admins update product-images" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete product-images" ON storage.objects;

CREATE POLICY "Public read product-images" ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');
CREATE POLICY "Admins upload product-images" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'product-images' AND public.is_admin());
CREATE POLICY "Admins update product-images" ON storage.objects
  FOR UPDATE USING (bucket_id = 'product-images' AND public.is_admin());
CREATE POLICY "Admins delete product-images" ON storage.objects
  FOR DELETE USING (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "Public read reels-videos" ON storage.objects;
DROP POLICY IF EXISTS "Admins upload reels-videos" ON storage.objects;
DROP POLICY IF EXISTS "Admins update reels-videos" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete reels-videos" ON storage.objects;

CREATE POLICY "Public read reels-videos" ON storage.objects
  FOR SELECT USING (bucket_id = 'reels-videos');
CREATE POLICY "Admins upload reels-videos" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'reels-videos' AND public.is_admin());
CREATE POLICY "Admins update reels-videos" ON storage.objects
  FOR UPDATE USING (bucket_id = 'reels-videos' AND public.is_admin());
CREATE POLICY "Admins delete reels-videos" ON storage.objects
  FOR DELETE USING (bucket_id = 'reels-videos' AND public.is_admin());

-- ============================================================================
-- ROLLBACK INSTRUCTIONS (if needed):
-- Restore previous `auth.role() = 'authenticated'` policies and drop `is_admin()`.
-- ============================================================================

