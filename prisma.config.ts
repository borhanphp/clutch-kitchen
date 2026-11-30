import "dotenv/config";
import { defineConfig } from "prisma/config";

// This config is only read by the Prisma CLI. Migrations cannot run through Supabase's
// transaction pooler, so migrate/studio use DIRECT_URL (session pooler, port 5432) when set.
// The running app connects with DATABASE_URL from schema.prisma.
// `prisma generate` needs no database, so a build without these variables still works.
const cliUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;

const base = {
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
};

export default defineConfig(
  cliUrl ? { ...base, engine: "classic", datasource: { url: cliUrl } } : base,
);
