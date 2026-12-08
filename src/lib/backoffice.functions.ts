import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  adminCreateSchema,
  adminUpdateSchema,
  INITIAL_SUPER_ADMIN_EMAIL,
  normalizeAdminPermissions,
  staffCreateSchema,
  staffStatusSchema,
  type AdminPermission,
  type AppRole,
} from "./backoffice.schemas";

type UserSupabase = SupabaseClient<Database>;

export type BackOfficeAccess = {
  userId: string;
  email: string;
  fullName: string;
  mobileNumber: string | null;
  role: AppRole;
  permissions: AdminPermission[];
};

async function assertSuperAdmin(supabase: UserSupabase, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (error || !data) throw new Error("Only the Super Admin can perform this action.");
}

async function assertStaffManager(supabase: UserSupabase, userId: string) {
  const { data: isSuperAdmin, error: roleError } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "super_admin",
  });
  if (!roleError && isSuperAdmin) return;

  const { data: canManageStaff, error: permissionError } = await supabase.rpc("has_permission", {
    _user_id: userId,
    _permission: "staff:manage",
  });
  if (permissionError || !canManageStaff) {
    throw new Error("You do not have permission to manage staff.");
  }
}

export const sendInitialSuperAdminInvite = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existingSuperAdmin, error: lookupError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "super_admin")
      .limit(1)
      .maybeSingle();

    if (lookupError || existingSuperAdmin) {
      return {
        ok: false,
        message: existingSuperAdmin
          ? "First-time setup has already been completed. Sign in with your account."
          : "First-time setup is unavailable right now.",
      };
    }

    const request = getRequest();
    if (!request) {
      return { ok: false, message: "Could not prepare the invitation. Please try again." };
    }
    const redirectTo = new URL("/setup-password", request.url).toString();
    const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      INITIAL_SUPER_ADMIN_EMAIL,
      { redirectTo, data: { full_name: "Super Admin" } },
    );

    if (error || !data.user) {
      return {
        ok: false,
        message: "Could not send the setup invitation. Check the email service and try again.",
      };
    }

    const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
      { user_id: data.user.id, role: "super_admin" },
      { onConflict: "user_id,role" },
    );
    if (roleError) {
      await supabaseAdmin.auth.admin.deleteUser(data.user.id);
      return { ok: false, message: "Could not finish first-time setup. Please try again." };
    }

    return {
      ok: true,
      message: `A secure setup invitation was sent to ${INITIAL_SUPER_ADMIN_EMAIL}.`,
    };
  } catch {
    return { ok: false, message: "Could not send the setup invitation. Please try again." };
  }
});

export const getCurrentUserAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<BackOfficeAccess | null> => {
    const { data: authData, error: authError } = await context.supabase.auth.getUser();
    if (authError || !authData.user) return null;
    const user = authData.user;

    const { data: profile, error: profileError } = await context.supabase
      .from("profiles")
      .select("full_name, mobile_number, is_active")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (profileError || !profile?.is_active) return null;

    const { data: roleRows, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (roleError) return null;

    let roles = roleRows ?? [];
    const hasSuperAdmin = roles.some((row) => row.role === "super_admin");
    const isVerifiedInitialAdmin =
      user.email?.toLowerCase() === INITIAL_SUPER_ADMIN_EMAIL && Boolean(user.email_confirmed_at);

    if (!hasSuperAdmin && isVerifiedInitialAdmin) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: existingSuperAdmin, error: existingRoleError } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin")
        .limit(1)
        .maybeSingle();

      if (!existingRoleError && !existingSuperAdmin) {
        const { error: grantError } = await supabaseAdmin.from("user_roles").upsert(
          { user_id: context.userId, role: "super_admin" },
          { onConflict: "user_id,role" },
        );
        if (!grantError) roles = [...roles, { role: "super_admin" }];
      }
    }

    const role: AppRole | undefined = roles.some((row) => row.role === "super_admin")
      ? "super_admin"
      : roles.some((row) => row.role === "admin")
        ? "admin"
        : roles.some((row) => row.role === "staff")
          ? "staff"
          : undefined;
    if (!role) return null;

    let permissions: AdminPermission[] = [];
    if (role === "admin") {
      const { data: permissionRows, error: permissionError } = await context.supabase
        .from("admin_permissions")
        .select("permission")
        .eq("user_id", context.userId);
      if (permissionError) return null;
      permissions = normalizeAdminPermissions((permissionRows ?? []).map((row) => row.permission));
    }

    return {
      userId: context.userId,
      email: user.email ?? "",
      fullName: profile.full_name,
      mobileNumber: profile.mobile_number,
      role,
      permissions,
    };
  });

export const listAdminAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roleRows, error: roleError } = await context.supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin");
    if (roleError) throw new Error("Could not load administrators.");
    const userIds = (roleRows ?? []).map((row) => row.user_id);
    if (userIds.length === 0) return [];

    const [{ data: profiles, error: profileError }, { data: permissionRows, error: permissionError }, { data: authUsers, error: authError }] =
      await Promise.all([
        supabaseAdmin
          .from("profiles")
          .select("user_id, full_name, mobile_number, is_active")
          .in("user_id", userIds),
        supabaseAdmin.from("admin_permissions").select("user_id, permission").in("user_id", userIds),
        supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);

    if (profileError || permissionError || authError) {
      throw new Error("Could not load administrators.");
    }

    return (profiles ?? []).map((profile) => {
      const authUser = authUsers.users.find((item) => item.id === profile.user_id);
      const permissions = (permissionRows ?? [])
        .filter((item) => item.user_id === profile.user_id)
        .map((item) => item.permission);
      return {
        user_id: profile.user_id,
        email: authUser?.email ?? "",
        full_name: profile.full_name,
        mobile_number: profile.mobile_number ?? "",
        is_active: profile.is_active,
        permissions: normalizeAdminPermissions(permissions),
      };
    });
  });

export const createAdminAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminCreateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const permissions = normalizeAdminPermissions(data.permissions);
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: data.email.toLowerCase(),
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.full_name },
    });
    if (createError || !created.user) {
      const message = createError?.message.toLowerCase().includes("already")
        ? "That email address is already registered."
        : "Could not create the administrator. Check the details and try again.";
      throw new Error(message);
    }

    const userId = created.user.id;
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ full_name: data.full_name, mobile_number: data.mobile_number })
      .eq("user_id", userId);
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: userId, role: "admin" });
    const { error: permissionError } = permissions.length
      ? await supabaseAdmin.from("admin_permissions").insert(
          permissions.map((permission) => ({
            user_id: userId,
            permission,
            granted_by: context.userId,
          })),
        )
      : { error: null };

    if (profileError || roleError || permissionError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new Error("Could not finish administrator setup. Please try again.");
    }
    return { ok: true };
  });

export const updateAdminAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminUpdateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: adminRole, error: adminRoleError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("user_id", data.user_id)
      .eq("role", "admin")
      .maybeSingle();
    if (adminRoleError || !adminRole) throw new Error("Administrator not found.");

    const permissions = normalizeAdminPermissions(data.permissions);
    const { data: previousPermissions } = await supabaseAdmin
      .from("admin_permissions")
      .select("permission")
      .eq("user_id", data.user_id);
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name: data.full_name,
        mobile_number: data.mobile_number,
        is_active: data.is_active,
      })
      .eq("user_id", data.user_id);
    if (profileError) throw new Error("Could not update this administrator.");

    const { error: deletePermissionsError } = await supabaseAdmin
      .from("admin_permissions")
      .delete()
      .eq("user_id", data.user_id);
    if (deletePermissionsError) throw new Error("Could not update permissions.");

    const { error: insertPermissionsError } = permissions.length
      ? await supabaseAdmin.from("admin_permissions").insert(
          permissions.map((permission) => ({
            user_id: data.user_id,
            permission,
            granted_by: context.userId,
          })),
        )
      : { error: null };
    if (insertPermissionsError) {
      const restore = previousPermissions ?? [];
      if (restore.length) {
        await supabaseAdmin.from("admin_permissions").insert(
          restore.map((item) => ({
            user_id: data.user_id,
            permission: item.permission,
            granted_by: context.userId,
          })),
        );
      }
      throw new Error("Could not update permissions.");
    }
    return { ok: true };
  });

export const createStaffAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => staffCreateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertStaffManager(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: panchayath }, { data: ward }, { data: category }] = await Promise.all([
      context.supabase
        .from("panchayaths")
        .select("id")
        .eq("id", data.panchayath_id)
        .eq("is_active", true)
        .maybeSingle(),
      context.supabase
        .from("wards")
        .select("id, panchayath_id")
        .eq("id", data.ward_id)
        .eq("is_active", true)
        .maybeSingle(),
      context.supabase
        .from("job_categories")
        .select("id")
        .eq("id", data.job_category_id)
        .eq("is_active", true)
        .maybeSingle(),
    ]);
    if (!panchayath || !ward || ward.panchayath_id !== panchayath.id || !category) {
      throw new Error("Choose an active panchayath, its ward, and an active job category.");
    }

    const { data: duplicateProfile } = await supabaseAdmin
      .from("profiles")
      .select("user_id")
      .eq("mobile_number", data.mobile_number)
      .maybeSingle();
    if (duplicateProfile) throw new Error("That mobile number is already registered.");

    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({
      phone: `+91${data.mobile_number}`,
      password: data.password,
      phone_confirm: true,
      user_metadata: { full_name: data.full_name },
    });
    if (createError || !created.user) {
      const message = createError?.message.toLowerCase().includes("already")
        ? "That mobile number is already registered."
        : "Could not create the staff account. Check the details and try again.";
      throw new Error(message);
    }

    const userId = created.user.id;
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({
        full_name: data.full_name,
        mobile_number: data.mobile_number,
        date_of_birth: data.date_of_birth,
      })
      .eq("user_id", userId);
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: userId, role: "staff" });
    const { error: membershipError } = await supabaseAdmin.from("staff_members").insert({
      user_id: userId,
      panchayath_id: data.panchayath_id,
      ward_id: data.ward_id,
      job_category_id: data.job_category_id,
      created_by: context.userId,
    });

    if (profileError || roleError || membershipError) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new Error("Could not finish staff setup. Please check the selected ward and try again.");
    }
    return { ok: true };
  });

export const updateStaffStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => staffStatusSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertStaffManager(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: staffRole, error: staffRoleError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("user_id", data.user_id)
      .eq("role", "staff")
      .maybeSingle();
    if (staffRoleError || !staffRole) throw new Error("Staff member not found.");

    const { data: updatedStaff, error: staffError } = await supabaseAdmin
      .from("staff_members")
      .update({ is_active: data.is_active })
      .eq("user_id", data.user_id)
      .select("user_id")
      .maybeSingle();
    if (staffError || !updatedStaff) throw new Error("Could not update this staff member.");

    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .update({ is_active: data.is_active })
      .eq("user_id", data.user_id);
    if (profileError) {
      await supabaseAdmin
        .from("staff_members")
        .update({ is_active: !data.is_active })
        .eq("user_id", data.user_id);
      throw new Error("Could not update this staff member.");
    }
    return { ok: true };
  });