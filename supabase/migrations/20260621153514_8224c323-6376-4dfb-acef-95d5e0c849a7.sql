
-- Notifications table
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users read own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "users update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "service can insert notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, read, created_at DESC);

ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;

-- Trigger: notify carrier when their offer is accepted/rejected by customer
CREATE OR REPLACE FUNCTION public.notify_offer_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _title text;
  _body text;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('accepted','rejected') THEN
    IF NEW.status = 'accepted' THEN
      _title := 'Teklifin kabul edildi 🎉';
      _body := 'Müşteri ' || NEW.price::text || ' ₺ teklifini kabul etti.';
    ELSE
      _title := 'Teklifin reddedildi';
      _body := 'Müşteri ' || NEW.price::text || ' ₺ teklifini reddetti.';
    END IF;
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (NEW.carrier_id, 'offer_' || NEW.status, _title, _body, '/pazarlik/' || NEW.request_id::text);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_offer_status_change ON public.offers;
CREATE TRIGGER trg_notify_offer_status_change
AFTER UPDATE ON public.offers
FOR EACH ROW EXECUTE FUNCTION public.notify_offer_status_change();
