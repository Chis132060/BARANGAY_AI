-- Create public storage bucket and staff-scoped policies for announcement images.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'announcement-images',
  'announcement-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Announcement images public read" ON storage.objects;
CREATE POLICY "Announcement images public read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'announcement-images');

DROP POLICY IF EXISTS "Announcement images staff upload" ON storage.objects;
CREATE POLICY "Announcement images staff upload"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'announcement-images' AND public.is_barangay_staff());

DROP POLICY IF EXISTS "Announcement images staff update" ON storage.objects;
CREATE POLICY "Announcement images staff update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'announcement-images' AND public.is_barangay_staff())
  WITH CHECK (bucket_id = 'announcement-images' AND public.is_barangay_staff());
