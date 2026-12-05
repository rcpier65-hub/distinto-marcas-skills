BEGIN;
CREATE TABLE IF NOT EXISTS public.finance_payment_notices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 delivery_key text NOT NULL UNIQUE,
 recipient text NOT NULL,
 subject text NOT NULL,
 message text NOT NULL,
 filename text NOT NULL,
 mime_type text NOT NULL CHECK (mime_type IN ('application/pdf','image/png','image/jpeg','image/webp')),
 file_data bytea NOT NULL CHECK (octet_length(file_data) BETWEEN 1 AND 8388608),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sending','sent','failed','uncertain')),
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
 created_by uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
 sent_by uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 message_id text
);
CREATE INDEX IF NOT EXISTS finance_notice_history ON public.finance_payment_notices(created_at DESC,id DESC);
ALTER TABLE public.finance_payment_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_payment_notices FROM PUBLIC,anon,authenticated;
COMMIT;
