BEGIN;
-- Only the current JDH portal login. Linking another viewer later does not grant pricing.
CREATE TABLE public.web_price_grants (
  brand_id uuid NOT NULL REFERENCES public.marcas(id) CHECK (brand_id = '25f7d1e5-edfd-4e8b-98de-c248b0466b7e'),
  link_id uuid PRIMARY KEY REFERENCES public.marca_clientes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  UNIQUE (brand_id,user_id)
);
CREATE TABLE public.web_price_changes (
  id uuid PRIMARY KEY,
  brand_id uuid NOT NULL REFERENCES public.marcas(id) CHECK (brand_id = '25f7d1e5-edfd-4e8b-98de-c248b0466b7e'),
  user_id uuid NOT NULL,
  product_id int NOT NULL CHECK(product_id > 0),
  product_name text NOT NULL,
  source text NOT NULL CHECK(source IN ('pdf','chat','manual')),
  mode text NOT NULL CHECK(mode IN ('regular','sale','clear','final')),
  changes jsonb NOT NULL CHECK(jsonb_typeof(changes)='array' AND jsonb_array_length(changes) BETWEEN 1 AND 100),
  selected int[],
  verified int[],
  status text NOT NULL DEFAULT 'preview' CHECK(status IN ('preview','applying','applied','partial','uncertain','stale','reverting','reverted','failed')),
  confirmed_at timestamptz,
  undo_requested boolean NOT NULL DEFAULT false,
  decided_by uuid,
  reverted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX web_price_recent ON public.web_price_changes(brand_id,updated_at DESC);
CREATE INDEX web_price_actor ON public.web_price_changes(user_id,created_at DESC);
ALTER TABLE public.web_price_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.web_price_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.web_price_grants, public.web_price_changes FROM public,anon,authenticated;
INSERT INTO public.web_assistant_brands(brand_id,enabled)
SELECT id,false FROM public.marcas WHERE id='25f7d1e5-edfd-4e8b-98de-c248b0466b7e' AND slug='jdh-outdoor'
ON CONFLICT DO NOTHING;
INSERT INTO public.web_price_grants(brand_id,link_id,user_id)
SELECT c.marca_id,c.id,c.auth_user_id FROM public.marca_clientes c JOIN auth.users u ON u.id=c.auth_user_id
WHERE c.marca_id='25f7d1e5-edfd-4e8b-98de-c248b0466b7e' AND u.deleted_at IS NULL AND u.email_confirmed_at IS NOT NULL
AND NOT EXISTS(SELECT 1 FROM public.team_members t WHERE t.auth_user_id=c.auth_user_id)
AND (SELECT count(*) FROM public.marca_clientes WHERE marca_id=c.marca_id)=1;
COMMIT;
