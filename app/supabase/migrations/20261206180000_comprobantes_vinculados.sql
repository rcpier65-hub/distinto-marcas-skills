-- Private proof-of-payment notices linked to existing ledger entries. No balances change.
BEGIN;
ALTER TABLE public.finance_payment_notices
  ADD COLUMN IF NOT EXISTS charge_id uuid REFERENCES public.finance_charges(id),
  ADD COLUMN IF NOT EXISTS movement_id uuid REFERENCES public.finance_movements(id);
CREATE INDEX IF NOT EXISTS finance_payment_notices_charge ON public.finance_payment_notices(charge_id);
COMMIT;
