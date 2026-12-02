// Canonical form of a discount code; used for lookups and de-duplication.
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

// Returns the percentage off for a discount code, or undefined if the code is not valid.
export function lookupDiscount(code: string): number | undefined {
  switch (normalizeCode(code)) {
    case "SAVE10":
      return 10;
    case "SAVE20":
      return 20;
    case "WELCOME5":
      return 5;
    default:
      return undefined;
  }
}
