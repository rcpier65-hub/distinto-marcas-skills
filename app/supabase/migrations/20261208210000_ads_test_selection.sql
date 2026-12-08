-- Selection is a private plan, never an instruction to publish or spend.
ALTER TABLE ads_content_state ADD COLUMN IF NOT EXISTS target_campaign_id text;
ALTER TABLE ads_content_state ADD COLUMN IF NOT EXISTS selected_fingerprint text;
ALTER TABLE ads_content_state ADD COLUMN IF NOT EXISTS selected_at timestamptz;
