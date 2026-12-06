BEGIN;
-- Contact address for payment receipts; independent from authentication email.
ALTER TABLE public.finance_member_payment_profiles
  ADD COLUMN IF NOT EXISTS payment_email text
  CHECK (payment_email IS NULL OR (length(payment_email) BETWEEN 3 AND 180 AND payment_email = btrim(payment_email)));
COMMIT;
