import { promises as dns } from "node:dns";
import { z } from "zod";
import { ROOT_DOMAIN } from "@/lib/host";

// Custom domains. A restaurant points its own domain at us and proves it with DNS:
//   CNAME  pos.kacchighor.com → tenants.clutchkitchenbd.com   (subdomains)
//   A      kacchighor.com     → the server's IP address         (apex domains)
//   TXT    _clutchkitchen.kacchighor.com = <verifyToken>        (domains behind a proxy such as Cloudflare)
// Only verified domains open the app and get a TLS certificate (see /api/internal/domain-check).

export const CNAME_TARGET = (process.env.CUSTOM_DOMAIN_TARGET || `tenants.${ROOT_DOMAIN}`).toLowerCase();
export const SERVER_IPS = (process.env.SERVER_IPS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
export const TXT_PREFIX = "_clutchkitchen";
export const MAX_DOMAINS = 5;

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

export const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, ""))
  .refine((v) => v.length <= 253 && v.split(".").length >= 2 && v.split(".").every((l) => LABEL.test(l)), "Enter a domain such as pos.yourrestaurant.com")
  .refine((v) => !/^\d+(\.\d+){3}$/.test(v), "Enter a domain name, not an IP address")
  .refine((v) => v !== ROOT_DOMAIN && !v.endsWith(`.${ROOT_DOMAIN}`), `Addresses under ${ROOT_DOMAIN} are given automatically`)
  .refine((v) => !v.endsWith(".localhost") && v !== "localhost", "Enter a public domain");

export type DnsCheck = { ok: true; via: "CNAME" | "A" | "TXT" } | { ok: false; error: string };

type Resolver = {
  resolveCname(h: string): Promise<string[]>;
  resolve4(h: string): Promise<string[]>;
  resolve6(h: string): Promise<string[]>;
  resolveTxt(h: string): Promise<string[][]>;
};

const quiet = <T>(p: Promise<T[]>) => p.catch(() => [] as T[]);

/** Checks that a hostname points at us, by any of the three records above. */
export async function checkDns(hostname: string, verifyToken: string, slug: string, resolver: Resolver = dns): Promise<DnsCheck> {
  const [cnames, v4, v6, txt] = await Promise.all([
    quiet(resolver.resolveCname(hostname)),
    quiet(resolver.resolve4(hostname)),
    quiet(resolver.resolve6(hostname)),
    quiet(resolver.resolveTxt(`${TXT_PREFIX}.${hostname}`)),
  ]);
  const targets = new Set([CNAME_TARGET, `${slug}.${ROOT_DOMAIN}`]);
  if (cnames.some((c) => targets.has(c.toLowerCase().replace(/\.$/, "")))) return { ok: true, via: "CNAME" };
  if (SERVER_IPS.length && [...v4, ...v6].some((ip) => SERVER_IPS.includes(ip))) return { ok: true, via: "A" };
  if (txt.some((parts) => parts.join("").trim() === verifyToken)) return { ok: true, via: "TXT" };

  if (!cnames.length && !v4.length && !v6.length) return { ok: false, error: "No DNS records found yet. DNS changes can take up to a few hours." };
  if (cnames.length) return { ok: false, error: `The CNAME points to ${cnames[0]}, not ${CNAME_TARGET}.` };
  return {
    ok: false,
    error: SERVER_IPS.length
      ? `The domain points to ${[...v4, ...v6].join(", ")}, not ${SERVER_IPS.join(" or ")}.`
      : `Add a CNAME record to ${CNAME_TARGET}, or the TXT record shown.`,
  };
}

/** https:// address of an organization: its primary verified domain, else its subdomain. */
export function publicOrigin(slug: string, domains: { hostname: string; isPrimary: boolean; verifiedAt: Date | null }[]) {
  const primary = domains.find((d) => d.isPrimary && d.verifiedAt);
  return `https://${primary?.hostname ?? `${slug}.${ROOT_DOMAIN}`}`;
}
