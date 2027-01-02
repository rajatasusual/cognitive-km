-- 1. Create private bucket for raw documents
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sources',
  'sources',
  false,
  52428800, -- 50MB limit
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

-- 2. Restrict object access to {user_id}/...
create policy "Users can upload own sources"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'sources'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Users can read own sources"
on storage.objects for select to authenticated
using (
  bucket_id = 'sources'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Users can delete own sources"
on storage.objects for delete to authenticated
using (
  bucket_id = 'sources'
  and (storage.foldername(name))[1] = auth.uid()::text
);
