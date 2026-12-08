import { describe, expect, it } from "vitest";

import { matchesIndianMobile, mobileLoginAuthEmail } from "./mobile-auth.server";

describe("mobile sign-in identity helpers", () => {
  it("maps a 10-digit number to a non-deliverable internal login email", () => {
    expect(mobileLoginAuthEmail("9497589096")).toBe("mobile-9497589096@login.elife.invalid");
  });

  it("matches Indian auth phone values with or without a plus sign", () => {
    expect(matchesIndianMobile("+919497589096", "9497589096")).toBe(true);
    expect(matchesIndianMobile("919497589096", "9497589096")).toBe(true);
    expect(matchesIndianMobile("+919497589095", "9497589096")).toBe(false);
    expect(matchesIndianMobile(null, "9497589096")).toBe(false);
  });
});