
-- Trigger: when assigned_carrier_id becomes NULL (e.g. carrier deleted via FK SET NULL)
-- on an active request, reset status to 'open' and notify the customer.
CREATE OR REPLACE FUNCTION public.reopen_on_carrier_removed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.assigned_carrier_id IS NULL
     AND OLD.assigned_carrier_id IS NOT NULL
     AND NEW.status IN ('assigned','in_transit') THEN
    NEW.status := 'open';
    INSERT INTO public.notifications (user_id, type, title, body, link)
    VALUES (
      NEW.customer_id,
      'carrier_removed',
      'Taşıyıcı kaldırıldı',
      'İlanına atanmış taşıyıcı sistemden kaldırıldı. İlan tekrar açık duruma getirildi.',
      '/talepler/' || NEW.id::text
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reopen_on_carrier_removed ON public.load_requests;
CREATE TRIGGER trg_reopen_on_carrier_removed
BEFORE UPDATE OF assigned_carrier_id ON public.load_requests
FOR EACH ROW
EXECUTE FUNCTION public.reopen_on_carrier_removed();

-- One-time cleanup of any pre-existing orphan states.
UPDATE public.load_requests
   SET status = 'open'
 WHERE assigned_carrier_id IS NULL
   AND status IN ('assigned','in_transit');
