BEGIN;
CREATE TABLE IF NOT EXISTS ads_automation_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 marca_id uuid NOT NULL UNIQUE REFERENCES marcas(id) ON DELETE CASCADE,
 account_id text NOT NULL,
 config jsonb NOT NULL,
 context jsonb NOT NULL,
 enabled boolean NOT NULL DEFAULT false,
 revision integer NOT NULL DEFAULT 1,
 authorized_by uuid NOT NULL REFERENCES auth.users(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 last_run_at timestamptz,
 last_result jsonb
);
CREATE TABLE IF NOT EXISTS ads_automation_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 plan_id uuid NOT NULL REFERENCES ads_automation_plans(id) ON DELETE CASCADE,
 publicacion_id uuid NOT NULL REFERENCES publicaciones(id),
 fingerprint text NOT NULL,
 plan_revision integer NOT NULL,
 state text NOT NULL DEFAULT 'queued',
 video_id text, creative_id text, ad_id text, promoted_ad_id text,
 last_action_at timestamptz,
 detail text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(publicacion_id,fingerprint)
);
CREATE TABLE IF NOT EXISTS ads_automation_operations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 job_id uuid NOT NULL REFERENCES ads_automation_jobs(id) ON DELETE CASCADE,
 kind text NOT NULL,
 state text NOT NULL DEFAULT 'sending',
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(job_id,kind)
);
ALTER TABLE ads_automation_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE ads_automation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ads_automation_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ads_automation_plans,ads_automation_jobs,ads_automation_operations FROM anon,authenticated;
GRANT ALL ON ads_automation_plans,ads_automation_jobs,ads_automation_operations TO service_role;
CREATE INDEX IF NOT EXISTS ads_automation_jobs_plan ON ads_automation_jobs(plan_id,created_at);
COMMIT;
