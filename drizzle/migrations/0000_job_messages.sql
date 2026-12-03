CREATE TABLE public.job_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.load_requests(id) ON DELETE CASCADE,
  sender_id uuid,
  kind text NOT NULL DEFAULT 'user' CHECK (kind IN ('user','agent','action')),
  content text NOT NULL DEFAULT '',
  action jsonb,
  action_status text CHECK (action_status IN ('pending','approved','rejected')),
  action_for uuid,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_messages_req_idx ON public.job_messages(request_id, created_at);
GRANT SELECT, INSERT ON public.job_messages TO authenticated;
GRANT ALL ON public.job_messages TO service_role;
ALTER TABLE public.job_messages ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_job_participant(_request_id uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.load_requests lr WHERE lr.id=_request_id AND (lr.customer_id=_uid OR lr.assigned_carrier_id=_uid))
      OR public.carrier_has_offer_on_request(_request_id,_uid)
      OR public.has_role(_uid,'admin')
$$;

CREATE POLICY "participants read" ON public.job_messages FOR SELECT TO authenticated
  USING (public.is_job_participant(request_id, auth.uid()));
CREATE POLICY "participants write own" ON public.job_messages FOR INSERT TO authenticated
  WITH CHECK (kind='user' AND sender_id=auth.uid() AND public.is_job_participant(request_id, auth.uid()));