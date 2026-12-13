import { z } from "zod";

// Staff sign in with one field: their email, mobile number or username. Each is unique within an
// organization, and the three never overlap: usernames cannot contain "@" or be only digits.

/** The last 10 digits, so 01712345678, +8801712345678 and 8801712345678 are the same number. */
export function phoneKey(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export type LoginId = { field: "email" | "phoneKey" | "username"; value: string };

/** Works out which kind of identifier was typed. Returns null when it cannot be one. */
export function parseLoginId(raw: string): LoginId | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.includes("@")) return { field: "email", value: value.toLowerCase() };
  if (/^[+\d][\d\s-]*$/.test(value)) {
    const key = phoneKey(value);
    return key.length >= 6 ? { field: "phoneKey", value: key } : null;
  }
  return { field: "username", value: value.toLowerCase() };
}

const emptyToNull = (v: string) => v.trim() || null;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, "Usernames are 3–30 letters, digits, dots, dashes or underscores")
  .refine((v) => /[a-z]/.test(v), "A username needs at least one letter");

/** Email, mobile and username fields of a staff form; at least one must be filled in. */
export const loginFieldsSchema = z
  .object({
    email: z
      .string()
      .transform(emptyToNull)
      .pipe(z.string().email("Enter a valid email").transform((v) => v.toLowerCase()).nullable())
      .optional(),
    phone: z
      .string()
      .transform(emptyToNull)
      .pipe(z.string().refine((v) => phoneKey(v).length >= 6, "Enter a valid mobile number").nullable())
      .optional(),
    username: z.string().transform(emptyToNull).pipe(usernameSchema.nullable()).optional(),
  });

export type LoginFields = z.infer<typeof loginFieldsSchema>;

/** Database columns for the login fields that were sent (undefined leaves a column unchanged). */
export function loginColumns(f: LoginFields) {
  return {
    email: f.email,
    phone: f.phone,
    phoneKey: f.phone === undefined ? undefined : f.phone === null ? null : phoneKey(f.phone),
    username: f.username,
  };
}

export function hasLogin(u: { email?: string | null; phone?: string | null; username?: string | null }) {
  return Boolean(u.email || u.phone || u.username);
}

/** How a person is shown in lists: email, else mobile, else @username. */
export function loginLabel(u: { email: string | null; phone: string | null; username: string | null }) {
  return u.email ?? u.phone ?? (u.username ? `@${u.username}` : "");
}
