DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = '4fc1633b-bf5c-4f91-a705-7485a9a73e13'::uuid
      AND lower(email) = lower('evamarketingsolutions@gmail.com')
  ) THEN
    RAISE EXCEPTION 'The specified account ID and email do not match an existing user.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE role = 'super_admin'::public.app_role
      AND user_id <> 'fc0af184-8a61-431e-9497-938c099a84b0'::uuid
  ) THEN
    RAISE EXCEPTION 'The current Super Admin changed; role transfer was not applied.';
  END IF;

  DELETE FROM public.user_roles
  WHERE user_id = 'fc0af184-8a61-431e-9497-938c099a84b0'::uuid
    AND role = 'super_admin'::public.app_role;

  INSERT INTO public.user_roles (user_id, role)
  VALUES ('4fc1633b-bf5c-4f91-a705-7485a9a73e13'::uuid, 'super_admin'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;
END
$$;