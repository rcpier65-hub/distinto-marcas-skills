BEGIN;
CREATE TABLE IF NOT EXISTS public.finance_member_payment_profiles (
 member_id uuid PRIMARY KEY REFERENCES public.team_members(id) ON DELETE CASCADE,
 destinations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(destinations)='array' AND jsonb_array_length(destinations)<=3),
 preferred text CHECK (preferred IN ('yape','interbank','bcp')),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_member_payment_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_member_payment_profiles FROM PUBLIC, anon, authenticated;
COMMIT;
