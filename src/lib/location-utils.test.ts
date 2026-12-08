import { describe, expect, it } from "vitest";

import { createWardNumbers } from "@/lib/location-utils";

describe("createWardNumbers", () => {
  it("creates wards numbered 1 through 25 for a count of 25", () => {
    expect(createWardNumbers(25)).toEqual(
      Array.from({ length: 25 }, (_, index) => index + 1),
    );
  });

  it("rejects a count below one", () => {
    expect(() => createWardNumbers(0)).toThrow(RangeError);
  });
});