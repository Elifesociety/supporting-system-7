DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('super_admin', 'admin', 'staff'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE public.admin_permission AS ENUM ('staff:view', 'staff:manage', 'categories:manage', 'locations:manage'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON TYPE public.app_role TO authenticated, service_role;
GRANT USAGE ON TYPE public.admin_permission TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE requester uuid := auth.uid();
BEGIN
  IF requester IS NULL THEN RETURN false; END IF;
  IF requester <> _user_id AND NOT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.user_id = requester AND ur.role = 'super_admin' AND p.is_active
  ) THEN RETURN false; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.user_id = _user_id AND ur.role = _role AND p.is_active
  );
END; $$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _permission public.admin_permission)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE requester uuid := auth.uid();
BEGIN
  IF requester IS NULL THEN RETURN false; END IF;
  IF requester <> _user_id AND NOT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.profiles p ON p.user_id = ur.user_id
    WHERE ur.user_id = requester AND ur.role = 'super_admin' AND p.is_active
  ) THEN RETURN false; END IF;
  IF NOT public.has_role(_user_id, 'admin') THEN RETURN false; END IF;
  IF _permission = 'staff:view' AND EXISTS (
    SELECT 1 FROM public.admin_permissions ap WHERE ap.user_id = _user_id AND ap.permission = 'staff:manage'
  ) THEN RETURN true; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.admin_permissions ap WHERE ap.user_id = _user_id AND ap.permission = _permission
  );
END; $$;
REVOKE ALL ON FUNCTION public.has_permission(uuid, public.admin_permission) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(uuid, public.admin_permission) TO authenticated, service_role;

CREATE TABLE public.profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  mobile_number text UNIQUE,
  date_of_birth date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles visible to owner and authorized managers" ON public.profiles FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:view'));
CREATE TRIGGER profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own role and super admins can read all roles" ON public.user_roles FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));
CREATE TRIGGER user_roles_updated_at BEFORE UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.admin_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission public.admin_permission NOT NULL,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, permission)
);
GRANT SELECT ON public.admin_permissions TO authenticated;
GRANT ALL ON public.admin_permissions TO service_role;
ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read their own permissions and super admins can read all" ON public.admin_permissions FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));
CREATE TRIGGER admin_permissions_updated_at BEFORE UPDATE ON public.admin_permissions FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.job_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.job_categories TO authenticated;
GRANT ALL ON public.job_categories TO service_role;
ALTER TABLE public.job_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read job categories" ON public.job_categories FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Authorized managers can add job categories" ON public.job_categories FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'categories:manage'));
CREATE POLICY "Authorized managers can edit job categories" ON public.job_categories FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'categories:manage'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'categories:manage'));
CREATE POLICY "Authorized managers can remove job categories" ON public.job_categories FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'categories:manage'));
CREATE TRIGGER job_categories_updated_at BEFORE UPDATE ON public.job_categories FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.panchayaths (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  district text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, district)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.panchayaths TO authenticated;
GRANT ALL ON public.panchayaths TO service_role;
ALTER TABLE public.panchayaths ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read panchayaths" ON public.panchayaths FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Authorized managers can add panchayaths" ON public.panchayaths FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE POLICY "Authorized managers can edit panchayaths" ON public.panchayaths FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE POLICY "Authorized managers can remove panchayaths" ON public.panchayaths FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE TRIGGER panchayaths_updated_at BEFORE UPDATE ON public.panchayaths FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.wards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  panchayath_id uuid NOT NULL REFERENCES public.panchayaths(id) ON DELETE RESTRICT,
  ward_number integer NOT NULL,
  ward_name text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (panchayath_id, ward_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wards TO authenticated;
GRANT ALL ON public.wards TO service_role;
ALTER TABLE public.wards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read wards" ON public.wards FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'));
CREATE POLICY "Authorized managers can add wards" ON public.wards FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE POLICY "Authorized managers can edit wards" ON public.wards FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE POLICY "Authorized managers can remove wards" ON public.wards FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'locations:manage'));
CREATE TRIGGER wards_updated_at BEFORE UPDATE ON public.wards FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.staff_members (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  panchayath_id uuid NOT NULL REFERENCES public.panchayaths(id) ON DELETE RESTRICT,
  ward_id uuid NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  job_category_id uuid NOT NULL REFERENCES public.job_categories(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_members TO authenticated;
GRANT ALL ON public.staff_members TO service_role;
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read their own record and authorized admins can read staff" ON public.staff_members FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:view'));
CREATE POLICY "Authorized admins can add staff" ON public.staff_members FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:manage'));
CREATE POLICY "Authorized admins can edit staff" ON public.staff_members FOR UPDATE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:manage'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:manage'));
CREATE POLICY "Authorized admins can remove staff" ON public.staff_members FOR DELETE TO authenticated
USING (public.has_role(auth.uid(), 'super_admin') OR public.has_permission(auth.uid(), 'staff:manage'));
CREATE TRIGGER staff_members_updated_at BEFORE UPDATE ON public.staff_members FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.validate_staff_assignment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.wards w WHERE w.id = NEW.ward_id AND w.panchayath_id = NEW.panchayath_id
  ) THEN
    RAISE EXCEPTION 'Selected ward does not belong to the selected panchayath';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER validate_staff_assignment_before_save BEFORE INSERT OR UPDATE OF panchayath_id, ward_id ON public.staff_members
FOR EACH ROW EXECUTE FUNCTION public.validate_staff_assignment();

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE profile_name text;
BEGIN
  profile_name := COALESCE(NULLIF(left(trim(COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')), 120), ''), NULLIF(left(COALESCE(NEW.email, ''), 120), ''), NULLIF(NEW.phone, ''), 'New account');
  INSERT INTO public.profiles (user_id, full_name, mobile_number)
  VALUES (NEW.id, profile_name, NULLIF(NEW.phone, ''))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX idx_admin_permissions_user_id ON public.admin_permissions(user_id);
CREATE INDEX idx_wards_panchayath_id ON public.wards(panchayath_id);
CREATE INDEX idx_staff_members_panchayath_id ON public.staff_members(panchayath_id);
CREATE INDEX idx_staff_members_ward_id ON public.staff_members(ward_id);
CREATE INDEX idx_staff_members_job_category_id ON public.staff_members(job_category_id);
CREATE INDEX idx_staff_members_created_by ON public.staff_members(created_by);

INSERT INTO public.job_categories (name, description, is_demo) VALUES
('Field Operations', 'Sample category for field-based staff.', true),
('Community Services', 'Sample category for community-facing staff.', true);

DO $$
DECLARE demo_panchayath_id uuid;
BEGIN
  INSERT INTO public.panchayaths (name, district, is_demo)
  VALUES ('Demo Panchayath', 'Demo District', true)
  RETURNING id INTO demo_panchayath_id;
  INSERT INTO public.wards (panchayath_id, ward_number, ward_name, is_demo) VALUES
  (demo_panchayath_id, 1, 'Ward 1', true),
  (demo_panchayath_id, 2, 'Ward 2', true);
END; $$;