-- Photos are stored as WebP from Dec 17 (src/lib/image.ts): about a quarter
-- smaller than JPEG at the same quality. JPEG stays allowed so the bucket
-- still accepts anything stored the old way.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'image/webp']
 where id = 'crocshots';
