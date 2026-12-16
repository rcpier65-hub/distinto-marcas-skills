begin;
-- Existing tasks and batches keep their original 1..N replacement semantics.
alter table public.diseno_banner_tasks add column if not exists web_plan jsonb
  check (jsonb_typeof(web_plan)='object' and jsonb_array_length(web_plan->'positions')=quantity);
alter table public.web_banner_batches add column if not exists carousel_plan jsonb
  check (jsonb_typeof(carousel_plan)='object');
commit;
