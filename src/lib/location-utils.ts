export function createWardNumbers(count: number): number[] {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError("Ward count must be a positive whole number.");
  }

  return Array.from({ length: count }, (_, index) => index + 1);
}