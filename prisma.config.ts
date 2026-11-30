import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // This config is only read by the Prisma CLI (migrate, studio, db push). Migrations cannot run
  // through Supabase's transaction pooler, so the CLI uses DIRECT_URL (session pooler, port 5432)
  // when it is set. The running app connects with DATABASE_URL from schema.prisma.
  engine: "classic",
  datasource: {
    url: process.env.DIRECT_URL || env("DATABASE_URL"),
  },
});
