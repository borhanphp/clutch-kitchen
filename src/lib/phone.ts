// Phone numbers as typed by staff: digits with the usual separators, never letters.

const PHONE_TEXT = /^\+?[\d\s\-().]+$/;

/** Why a phone number cannot be saved, or null when it is fine. Empty is the caller's business. */
export function phoneProblem(value: string, minDigits = 6): string | null {
  const v = value.trim();
  if (!v) return null;
  if (!PHONE_TEXT.test(v)) return "Use digits only (spaces, +, - and brackets are fine).";
  if (v.replace(/\D/g, "").length < minDigits) return "This number is too short.";
  return null;
}
