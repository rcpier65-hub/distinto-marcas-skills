begin;
alter table public.marca_reuniones add column if not exists cliente_nuevo jsonb;
alter table public.marca_reuniones alter column marca_id drop not null;
do $$ begin
if not exists(select 1 from pg_constraint where conrelid='public.marca_reuniones'::regclass and conname='reunion_marca_o_cliente_nuevo') then
alter table public.marca_reuniones add constraint reunion_marca_o_cliente_nuevo check (
  (marca_id is not null and cliente_nuevo is null)
  or (marca_id is null and cliente_nuevo is not null and jsonb_typeof(cliente_nuevo) = 'object'
      and coalesce(length(trim(cliente_nuevo->>'nombre')),0) > 0
      and coalesce(length(trim(cliente_nuevo->>'correo')),0) > 0)
);
end if;
end $$;
create index if not exists reuniones_cliente_nuevo_fecha on public.marca_reuniones(fecha_hora desc) where cliente_nuevo is not null;
-- Las políticas actuales de cliente exigen marca_id vinculado a auth.uid().
-- Las reuniones sin marca solo son accesibles por el backend con permiso Calendario.
notify pgrst, 'reload schema';
commit;
