
DROP POLICY IF EXISTS "service can insert notifications" ON public.notifications;
REVOKE EXECUTE ON FUNCTION public.notify_offer_status_change() FROM anon, authenticated, public;
