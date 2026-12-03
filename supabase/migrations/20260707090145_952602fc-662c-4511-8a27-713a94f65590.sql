
REVOKE EXECUTE ON FUNCTION public.notify_push_on_notification_insert() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "app_settings readable by service" ON public.app_settings;
CREATE POLICY "app_settings no client access" ON public.app_settings FOR SELECT USING (false);
REVOKE ALL ON public.app_settings FROM authenticated, anon;
