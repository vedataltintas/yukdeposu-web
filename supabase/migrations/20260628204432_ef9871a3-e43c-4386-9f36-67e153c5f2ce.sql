-- Admin signup verification codes (sent to manager email)
CREATE TABLE public.admin_signup_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  attempts int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_signup_codes_email_idx ON public.admin_signup_codes (lower(email), created_at DESC);

GRANT ALL ON public.admin_signup_codes TO service_role;
-- intentionally no grants to anon/authenticated; all access is via SECURITY DEFINER server fns

ALTER TABLE public.admin_signup_codes ENABLE ROW LEVEL SECURITY;
-- no policies: table only accessible via service_role inside server functions
