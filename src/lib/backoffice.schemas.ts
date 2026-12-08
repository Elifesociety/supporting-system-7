import { z } from "zod";

export const ADMIN_PERMISSIONS = [
  "staff:view",
  "staff:manage",
  "categories:manage",
  "locations:manage",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export type AppRole = "super_admin" | "admin" | "staff";

const permissionSchema = z.enum(ADMIN_PERMISSIONS);
const tenDigitMobileSchema = z.string().regex(/^\d{10}$/, "Enter exactly 10 digits.");
const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Password is too long.");

export const mobileLoginSchema = z.object({
  mobile_number: tenDigitMobileSchema,
  password: z.string().min(1, "Enter your password."),
});

export const superAdminLoginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

export const firstSuperAdminSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120),
    mobile_number: tenDigitMobileSchema,
    password: passwordSchema,
    confirm_password: z.string(),
  })
  .refine((value) => value.password === value.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match.",
  });

function isCalendarDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const adminCreateSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120),
    mobile_number: tenDigitMobileSchema,
    password: passwordSchema,
    confirm_password: z.string(),
    permissions: z.array(permissionSchema).max(ADMIN_PERMISSIONS.length),
  })
  .refine((value) => value.password === value.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match.",
  });

export const adminUpdateSchema = z.object({
  user_id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(120),
  mobile_number: tenDigitMobileSchema,
  permissions: z.array(permissionSchema).max(ADMIN_PERMISSIONS.length),
  is_active: z.boolean(),
});

export const staffCreateSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120),
    mobile_number: tenDigitMobileSchema,
    date_of_birth: z.string().refine(isCalendarDate, "Enter a valid date."),
    panchayath_id: z.string().uuid(),
    ward_id: z.string().uuid(),
    job_category_id: z.string().uuid(),
    password: passwordSchema,
    confirm_password: z.string(),
  })
  .refine((value) => value.password === value.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match.",
  });

export const staffStatusSchema = z.object({
  user_id: z.string().uuid(),
  is_active: z.boolean(),
});

export function normalizeAdminPermissions(permissions: readonly AdminPermission[]) {
  const unique = [...new Set(permissions)];
  if (unique.includes("staff:manage") && !unique.includes("staff:view")) {
    unique.push("staff:view");
  }
  return unique;
}

export function canAccessModule(
  role: AppRole,
  permissions: readonly AdminPermission[],
  required: AdminPermission,
) {
  if (role === "super_admin") return true;
  if (role !== "admin") return false;
  if (required === "staff:view" && permissions.includes("staff:manage")) return true;
  return permissions.includes(required);
}

export function isStandardAdmin(role: AppRole | null | undefined): role is "admin" {
  return role === "admin";
}

export function canManageAdminAccounts(role: AppRole | null | undefined) {
  return role === "super_admin";
}
