import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // The unscoped Prisma client sees every organization's data. App code must use `prisma` from
    // "@/lib/prisma", which is limited to the current organization. Allowed exceptions are listed below.
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "@prisma/client", importNames: ["PrismaClient"], message: "Use prisma from @/lib/prisma (tenant-scoped)." },
          ],
          patterns: [
            { group: ["@/lib/prisma-root", "**/prisma-root"], message: "Use prisma from @/lib/prisma (tenant-scoped). rootPrisma crosses organizations." },
          ],
        },
      ],
    },
  },
  {
    // Tenant resolution, sign-in (one login page for every restaurant) and Caddy's domain check work
    // across organizations by design. (The platform admin is a separate app, ../admin.)
    files: [
      "src/lib/prisma.ts",
      "src/lib/prisma-root.ts",
      "src/lib/tenant.ts",
      "src/lib/login-accounts.ts",
      "src/app/api/internal/**",
      "prisma/**",
      "src/**/*.test.ts",
    ],
    rules: { "no-restricted-imports": "off" },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],
  },
];

export default eslintConfig;
