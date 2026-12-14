begin;
create table if not exists public.web_image_grants (
 member_id uuid not null references public.team_members(id),
 brand_id uuid not null references public.marcas(id),
 enabled boolean not null default true,
 primary key(member_id,brand_id)
);
create table if not exists public.web_image_requests (
 id uuid primary key,
 brand_id uuid not null references public.marcas(id),
 user_id uuid not null references auth.users(id),
 prompt text not null,
 reply text not null default '',
 status text not null check(status in ('processing','reply','ready','applying','applied','failed','uncertain','reverted','cancelled')),
 target jsonb,
 before_value jsonb,
 after_revision text,
 asset_path text,
 source_name text,
 new_media jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists web_image_history on public.web_image_requests(brand_id,user_id,created_at desc);
alter table public.web_image_grants enable row level security;
alter table public.web_image_requests enable row level security;
revoke all on public.web_image_grants,public.web_image_requests from anon,authenticated;
-- Explicit assignment; never grant access based on a designer role or display name.
insert into public.web_image_grants(member_id,brand_id)
select id,'25f7d1e5-edfd-4e8b-98de-c248b0466b7e'::uuid from public.team_members
where id='12e0ac52-d663-4900-b9e0-cdbed3141197'
on conflict do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('web-image-changes','web-image-changes',false,12582912,array['image/webp']) on conflict do nothing;
commit;
