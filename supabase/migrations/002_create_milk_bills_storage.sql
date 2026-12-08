-- Migration 002: Create private 'milk-bills' Storage bucket and per-user RLS policies
-- Expected object path format: <user-uuid>/<year>/<month>/<receipt-image.jpg>

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'milk-bills',
  'milk-bills',
  FALSE,
  10485760, -- 10 MB per scanned bill image
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Ensure RLS is enabled on storage.objects (enabled by default in Supabase)
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Users can only access files under their own UUID root folder: <auth.uid()>/...
DROP POLICY IF EXISTS "Farmers can view own bill images" ON storage.objects;
CREATE POLICY "Farmers can view own bill images"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Farmers can upload own bill images" ON storage.objects;
CREATE POLICY "Farmers can upload own bill images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Farmers can update own bill images" ON storage.objects;
CREATE POLICY "Farmers can update own bill images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Farmers can delete own bill images" ON storage.objects;
CREATE POLICY "Farmers can delete own bill images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'milk-bills'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
