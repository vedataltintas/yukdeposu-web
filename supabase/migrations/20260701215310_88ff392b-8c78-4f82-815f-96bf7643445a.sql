-- Restrict custom_departments read to authenticated users
DROP POLICY IF EXISTS "Custom departments are public to read" ON public.custom_departments;
CREATE POLICY "Authenticated users can read custom departments"
  ON public.custom_departments FOR SELECT
  TO authenticated
  USING (true);
REVOKE SELECT ON public.custom_departments FROM anon;

-- Lock down user_roles: only admins may INSERT / UPDATE / DELETE
CREATE POLICY "Only admins can insert user_roles"
  ON public.user_roles FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Only admins can update user_roles"
  ON public.user_roles FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Only admins can delete user_roles"
  ON public.user_roles FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));