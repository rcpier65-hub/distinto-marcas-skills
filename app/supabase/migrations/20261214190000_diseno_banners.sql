begin;
create table public.diseno_banner_categories (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 60),
 destination text not null check (destination in ('web','facebook','other')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create unique index diseno_banner_category_name on public.diseno_banner_categories(lower(trim(name)));
insert into public.diseno_banner_categories(id,name,destination) values
 ('fa3fcb0a-137d-45a2-9f71-bf2b1abeb001','Web','web'),
 ('fa3fcb0a-137d-45a2-9f71-bf2b1abeb002','Portada de Facebook','facebook');
create table public.diseno_banner_tasks (
 task_id uuid primary key references public.publicaciones(id) on delete cascade,
 category_id uuid not null references public.diseno_banner_categories(id),
 quantity integer not null check(quantity between 1 and 20)
);
create table public.diseno_banner_pieces (
 id uuid primary key default gen_random_uuid(),
 task_id uuid not null references public.diseno_banner_tasks(task_id) on delete cascade,
 position integer not null check(position between 1 and 20),
 drive_url text,
 ready_at timestamptz,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null,
 unique(task_id,position)
);
alter table public.web_image_requests add column design_piece_id uuid references public.diseno_banner_pieces(id) on delete set null;
alter table public.web_image_requests add column design_snapshot jsonb;
create index web_images_piece_history on public.web_image_requests(design_piece_id,created_at desc);
alter table public.diseno_banner_categories enable row level security;
alter table public.diseno_banner_tasks enable row level security;
alter table public.diseno_banner_pieces enable row level security;
revoke all on public.diseno_banner_categories,public.diseno_banner_tasks,public.diseno_banner_pieces from anon,authenticated;
commit;
