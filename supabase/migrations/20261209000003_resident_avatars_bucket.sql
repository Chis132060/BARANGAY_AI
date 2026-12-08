-- Create public storage bucket for resident profile photos (writes are performed via authenticated server actions).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resident-avatars',
  'resident-avatars',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Resident avatars public read" ON storage.objects;
CREATE POLICY "Resident avatars public read"
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'resident-avatars');
