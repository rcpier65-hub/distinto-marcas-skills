begin;
create table if not exists public.web_banner_batches (
 id uuid primary key,
 task_id uuid references public.publicaciones(id) on delete set null,
 brand_id uuid not null references public.marcas(id),
 user_id uuid not null references auth.users(id),
 task_name text not null,
 status text not null check(status in ('processing','ready','applying','applied','failed','uncertain','reverted','cancelled')),
 reply text not null default '',
 expected_revision text,
 after_revision text,
 preserved_positions integer[] not null default '{}',
 approved_by uuid references auth.users(id),
 approved_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists web_banner_task_history on public.web_banner_batches(task_id,created_at desc);
alter table public.web_banner_batches enable row level security;
revoke all on public.web_banner_batches from anon,authenticated;
alter table public.web_image_requests add column if not exists batch_id uuid references public.web_banner_batches(id);
create index if not exists web_image_batch on public.web_image_requests(batch_id) where batch_id is not null;
commit;
