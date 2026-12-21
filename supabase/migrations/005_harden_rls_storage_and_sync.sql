-- Migration 005: Phase 3 Supabase security, RLS, Storage, and sync hardening
-- Non-destructive & safe to apply on an existing project with farmer records.
-- Does NOT modify or drop existing records or disable Row Level Security.

-- 1. Harden updated_at trigger function with immutable empty search_path
CREATE OR REPLACE FUNCTION public.set_milk_records_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_milk_records_updated_at() FROM PUBLIC, anon;

-- 2. Prevent ownership transfer (user_id mutation) on UPDATE at the database level
CREATE OR REPLACE FUNCTION public.prevent_milk_records_owner_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Cannot change owner (user_id) of a milk record';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_milk_records_owner_change() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_milk_records_prevent_owner_change ON public.milk_records;
CREATE TRIGGER trg_milk_records_prevent_owner_change
  BEFORE UPDATE ON public.milk_records
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_milk_records_owner_change();

-- 3. Performance index for incremental & conflict-safe sync queries
CREATE INDEX IF NOT EXISTS idx_milk_records_user_updated
  ON public.milk_records (user_id, updated_at DESC);

-- 4. Re-assert least-privilege grants and RLS enforcement
REVOKE ALL ON TABLE public.milk_records FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.milk_records
  TO authenticated;
ALTER TABLE public.milk_records ENABLE ROW LEVEL SECURITY;

-- 5. Tighten INSERT/UPDATE RLS policies so receipt_image_path cannot point outside the owner folder
DROP POLICY IF EXISTS "Farmers can insert own milk records" ON public.milk_records;
CREATE POLICY "Farmers can insert own milk records"
  ON public.milk_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      receipt_image_path IS NULL
      OR (
        split_part(receipt_image_path, '/', 1) = auth.uid()::text
        AND position('..' in receipt_image_path) = 0
        AND receipt_image_path ~ '^[0-9a-fA-F-]{36}/[0-9]{4}/[0-9]{2}/[A-Za-z0-9._-]+$'
      )
    )
  );

DROP POLICY IF EXISTS "Farmers can update own milk records" ON public.milk_records;
CREATE POLICY "Farmers can update own milk records"
  ON public.milk_records
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      receipt_image_path IS NULL
      OR (
        split_part(receipt_image_path, '/', 1) = auth.uid()::text
        AND position('..' in receipt_image_path) = 0
        AND receipt_image_path ~ '^[0-9a-fA-F-]{36}/[0-9]{4}/[0-9]{2}/[A-Za-z0-9._-]+$'
      )
    )
  );

-- 6. Tighten private milk-bills Storage bucket (2 MB cap accommodates <=500 KB compressed uploads with readability headroom)
INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'milk-bills',
  'milk-bills',
  FALSE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Enforce strict <user-uuid>/<YYYY>/<MM>/<filename>.<ext> ownership & no traversal on uploads/updates
DROP POLICY IF EXISTS "Farmers can view own bill images" ON storage.objects;
CREATE POLICY "Farmers can view own bill images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND position('..' in name) = 0
  );

DROP POLICY IF EXISTS "Farmers can upload own bill images" ON storage.objects;
CREATE POLICY "Farmers can upload own bill images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND position('..' in name) = 0
    AND name ~ '^[0-9a-fA-F-]{36}/[0-9]{4}/[0-9]{2}/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|JPG|JPEG|PNG|WEBP)$'
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  );

DROP POLICY IF EXISTS "Farmers can update own bill images" ON storage.objects;
CREATE POLICY "Farmers can update own bill images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND position('..' in name) = 0
  )
  WITH CHECK (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND position('..' in name) = 0
    AND name ~ '^[0-9a-fA-F-]{36}/[0-9]{4}/[0-9]{2}/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp|JPG|JPEG|PNG|WEBP)$'
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
  );

DROP POLICY IF EXISTS "Farmers can delete own bill images" ON storage.objects;
CREATE POLICY "Farmers can delete own bill images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND position('..' in name) = 0
  );
