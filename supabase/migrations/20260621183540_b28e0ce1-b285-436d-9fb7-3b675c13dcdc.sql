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
    VALUES (
      NEW.carrier_id,
      'offer_' || NEW.status,
      _title,
      _body,
      '/pazarlik/' || NEW.request_id::text || '#offer-' || NEW.id::text
    );
  END IF;
  RETURN NEW;
END;
$$;