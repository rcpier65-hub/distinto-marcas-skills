-- Videos con objetivo «Video Ads» → campaña de testing de la marca, con revisión del agente y avisos por WhatsApp.
BEGIN;
-- Copy/título/botón que el agente dejó listo para el anuncio (se guarda antes de crear en Meta).
ALTER TABLE ads_automation_jobs ADD COLUMN IF NOT EXISTS revision jsonb;

-- Un aviso por anuncio y regla: no se repite cada 10 minutos.
CREATE TABLE IF NOT EXISTS ads_alerts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plan_id uuid NOT NULL REFERENCES ads_automation_plans(id) ON DELETE CASCADE,
 clave text NOT NULL,
 texto text NOT NULL,
 destino text,
 estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','enviado','sin_destino','error')),
 error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(plan_id, clave)
);
ALTER TABLE ads_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ads_alerts FROM anon, authenticated;
GRANT ALL ON ads_alerts TO service_role;
CREATE INDEX IF NOT EXISTS ads_alerts_plan_date ON ads_alerts(plan_id, created_at DESC);

-- «Video Ads» cuenta como objetivo de anuncio (sin distinguir mayúsculas), igual que «Anuncio»/«Ads».
CREATE OR REPLACE FUNCTION public.ads_track_content() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE f text; approved boolean; oldapproved boolean := false;
BEGIN
 IF NOT (EXISTS (SELECT 1 FROM unnest(coalesce(NEW.objetivos,'{}')) o WHERE lower(trim(o)) IN ('anuncio','ads','video ads'))
         OR coalesce(NEW.tipo_contenido,'{}') && ARRAY['ADS','Ads','Reel Anuncio']) THEN RETURN NEW; END IF;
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
 updated_at=now();
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ads_track_content() FROM PUBLIC,anon,authenticated;
COMMIT;
