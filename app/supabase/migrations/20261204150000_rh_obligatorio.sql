BEGIN;
CREATE TABLE IF NOT EXISTS public.finance_rh_policies (
 member_id uuid PRIMARY KEY REFERENCES public.team_members(id),
 rule_id uuid NOT NULL UNIQUE REFERENCES public.finance_rules(id),
 starts date NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_rh_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_rh_policies FROM anon, authenticated;
ALTER TABLE public.finance_documents ADD COLUMN IF NOT EXISTS payroll_due date;
CREATE UNIQUE INDEX IF NOT EXISTS finance_documents_payroll_due
 ON public.finance_documents(member_id,payroll_due)
 WHERE kind='rh' AND status<>'rejected' AND payroll_due IS NOT NULL;
COMMIT;
