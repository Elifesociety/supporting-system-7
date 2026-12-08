import { describe, expect, it } from "vitest";

import {
  canAccessModule,
  firstSuperAdminSchema,
  mobileLoginSchema,
  normalizeAdminPermissions,
  staffCreateSchema,
} from "./backoffice.schemas";

const validStaff = {
  full_name: "Asha Kumar",
  mobile_number: "9876543210",
  date_of_birth: "1994-06-12",
  panchayath_id: "123e4567-e89b-12d3-a456-426614174000",
  ward_id: "123e4567-e89b-12d3-a456-426614174001",
  job_category_id: "123e4567-e89b-12d3-a456-426614174002",
  password: "secure-pass-1",
  confirm_password: "secure-pass-1",
};

describe("back-office access and form rules", () => {
  it("requires exactly 10 digits for mobile-number sign-in", () => {
    expect(
      mobileLoginSchema.safeParse({ mobile_number: "9876543210", password: "pass" }).success,
    ).toBe(true);
    expect(
      mobileLoginSchema.safeParse({ mobile_number: "987654321", password: "pass" }).success,
    ).toBe(false);
    expect(
      mobileLoginSchema.safeParse({ mobile_number: "98765432101", password: "pass" }).success,
    ).toBe(false);
  });

  it("accepts first Super Admin details without collecting an email", () => {
    expect(
      firstSuperAdminSchema.safeParse({
        full_name: "Asha Kumar",
        mobile_number: "9876543210",
        password: "secure-pass-1",
        confirm_password: "secure-pass-1",
      }).success,
    ).toBe(true);
  });

  it("accepts a 10-digit mobile number and rejects other lengths", () => {
    expect(staffCreateSchema.safeParse(validStaff).success).toBe(true);
    expect(staffCreateSchema.safeParse({ ...validStaff, mobile_number: "987654321" }).success).toBe(
      false,
    );
    expect(
      staffCreateSchema.safeParse({ ...validStaff, mobile_number: "98765432101" }).success,
    ).toBe(false);
  });

  it("rejects staff passwords that do not match", () => {
    expect(
      staffCreateSchema.safeParse({ ...validStaff, confirm_password: "different-pass" }).success,
    ).toBe(false);
  });

  it("grants staff viewing when staff management is selected", () => {
    expect(normalizeAdminPermissions(["staff:manage"])).toEqual(["staff:manage", "staff:view"]);
    expect(canAccessModule("admin", ["staff:manage"], "staff:view")).toBe(true);
    expect(canAccessModule("admin", [], "locations:manage")).toBe(false);
    expect(canAccessModule("super_admin", [], "categories:manage")).toBe(true);
  });
});
