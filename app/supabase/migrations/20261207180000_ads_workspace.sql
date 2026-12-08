BEGIN;
CREATE TABLE IF NOT EXISTS public.ads_settings (
 marca_id uuid PRIMARY KEY REFERENCES public.marcas(id) ON DELETE CASCADE,
 settings jsonb NOT NULL DEFAULT '{}'::jsonb, revision integer NOT NULL DEFAULT 1,
 updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ads_snapshots (
 marca_id uuid REFERENCES public.marcas(id) ON DELETE CASCADE, account_id text NOT NULL,
 since_date date NOT NULL, until_date date NOT NULL, data jsonb NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(marca_id,account_id,since_date,until_date)
);
CREATE TABLE IF NOT EXISTS public.ads_content_state (
 publicacion_id uuid PRIMARY KEY REFERENCES public.publicaciones(id) ON DELETE CASCADE,
 fingerprint text NOT NULL, approved_fingerprint text, ad_id text, account_id text,
 stage text NOT NULL DEFAULT 'cola' CHECK(stage IN ('cola','prueba','ganador','pausado')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.ads_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), marca_id uuid NOT NULL REFERENCES public.marcas(id) ON DELETE CASCADE,
 actor_id uuid, action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ads_activity_brand_date ON public.ads_activity(marca_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.ads_chat (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), marca_id uuid NOT NULL REFERENCES public.marcas(id) ON DELETE CASCADE,
 user_id uuid NOT NULL, prompt text NOT NULL, answer text, state text NOT NULL DEFAULT 'pending',
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS ads_chat_brand_user ON public.ads_chat(marca_id,user_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ads_chat_one_pending ON public.ads_chat(marca_id,user_id) WHERE state='pending';
CREATE TABLE IF NOT EXISTS public.ads_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), marca_id uuid NOT NULL REFERENCES public.marcas(id) ON DELETE CASCADE,
 publicacion_id uuid REFERENCES public.publicaciones(id) ON DELETE CASCADE, storage_path text NOT NULL UNIQUE,
 mime text NOT NULL, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
-- Fingerprints cover the delivered version and copy; organic status stays independent.
CREATE OR REPLACE FUNCTION public.ads_content_fingerprint(p public.publicaciones) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT md5(jsonb_build_array(p.video_con_musica_url,p.video_sin_musica_url,p.copy,p.editado_at)::text)
$$;
CREATE OR REPLACE FUNCTION public.ads_track_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f text; approved boolean; oldapproved boolean := false;
BEGIN
 IF NOT (coalesce(NEW.objetivos,'{}') && ARRAY['Anuncio','Ads','ADS'] OR coalesce(NEW.tipo_contenido,'{}') && ARRAY['ADS','Ads','Reel Anuncio']) THEN RETURN NEW; END IF;
 f:=ads_content_fingerprint(NEW);
 approved:=coalesce(NEW.video_aprobado,false) OR NEW.aprobado_cliente_at IS NOT NULL;
 IF TG_OP='UPDATE' THEN oldapproved:=coalesce(OLD.video_aprobado,false) OR OLD.aprobado_cliente_at IS NOT NULL; END IF;
 INSERT INTO ads_content_state(publicacion_id,fingerprint,approved_fingerprint)
 VALUES(NEW.id,f,CASE WHEN approved THEN f END)
 ON CONFLICT(publicacion_id) DO UPDATE SET fingerprint=f,
 approved_fingerprint=CASE
  WHEN NOT approved THEN NULL
  WHEN NOT oldapproved OR (TG_OP='UPDATE' AND NEW.video_aprobado IS TRUE AND OLD.video_aprobado IS DISTINCT FROM TRUE) OR (TG_OP='UPDATE' AND NEW.aprobado_cliente_at IS DISTINCT FROM OLD.aprobado_cliente_at) THEN f
  WHEN ads_content_state.fingerprint=f THEN ads_content_state.approved_fingerprint
  ELSE NULL END,
 -- Keep the historical Meta link if a new version arrives; never launch a duplicate.
 updated_at=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ads_track_content() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.ads_content_fingerprint(public.publicaciones) FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS ads_content_version ON public.publicaciones;
CREATE TRIGGER ads_content_version AFTER INSERT OR UPDATE OF objetivos,tipo_contenido,video_con_musica_url,video_sin_musica_url,copy,editado_at,video_aprobado,aprobado_cliente_at ON public.publicaciones FOR EACH ROW EXECUTE FUNCTION public.ads_track_content();
INSERT INTO ads_content_state(publicacion_id,fingerprint,approved_fingerprint)
SELECT id,ads_content_fingerprint(p),CASE WHEN video_aprobado OR aprobado_cliente_at IS NOT NULL THEN ads_content_fingerprint(p) END
FROM public.publicaciones p WHERE coalesce(objetivos,'{}') && ARRAY['Anuncio','Ads','ADS'] OR coalesce(tipo_contenido,'{}') && ARRAY['ADS','Ads','Reel Anuncio']
ON CONFLICT(publicacion_id) DO NOTHING;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['ads_settings','ads_snapshots','ads_content_state','ads_activity','ads_chat','ads_files'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM anon,authenticated',t);
 EXECUTE format('GRANT ALL ON public.%I TO service_role',t);
 END LOOP;
END $$;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('ads-videos','ads-videos',false,52428800,ARRAY['video/mp4','video/quicktime','video/webm']) ON CONFLICT(id) DO NOTHING;
COMMIT;
