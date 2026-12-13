import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { clearFailures, isLimited, recordFailure } from "@/lib/rate-limit";
import { getFreshUser } from "@/lib/user-cache";
import { parseLoginId } from "@/lib/login-id";
import { requireTenant } from "@/lib/tenant";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      // The organization the account belongs to; a session is only valid on that organization's domains.
      orgId: string;
      email: string | null;
      name: string;
      role: Role;
      active: boolean;
    };
  }

  interface User {
    id: string;
    orgId: string;
    email: string | null;
    name: string;
    role: Role;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    orgId: string;
    role: Role;
    active: boolean;
  }
}

const MAX_ATTEMPTS = 5;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        login: { label: "Email, mobile or username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.login || !credentials.password) return null;
        const id = parseLoginId(credentials.login);
        if (!id) return null;

        // Accounts are looked up only in the organization whose domain this is.
        const tenant = await requireTenant();
        const key = `login:${tenant.id}:${id.field}:${id.value}`;
        if (isLimited(key, MAX_ATTEMPTS)) {
          throw new Error("Too many attempts. Try again in 15 minutes.");
        }

        const user = await prisma.user.findFirst({ where: { [id.field]: id.value } });
        const valid = user ? await bcrypt.compare(credentials.password, user.passwordHash) : false;

        if (!user || !valid) {
          recordFailure(key, LOCK_WINDOW_MS);
          return null;
        }
        if (!user.active) {
          throw new Error("This account has been deactivated.");
        }

        clearFailures(key);
        return { id: user.id, orgId: tenant.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.orgId = user.orgId;
        token.role = user.role;
        token.active = true;
        return token;
      }
      // Re-read role and status so demotions and deactivations apply immediately.
      if (token.id) {
        const fresh = await getFreshUser(token.id);
        token.active = Boolean(fresh?.active);
        if (fresh) {
          token.role = fresh.role;
          token.name = fresh.name;
          token.email = fresh.email;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
        session.user.orgId = token.orgId;
        session.user.role = token.role;
        session.user.active = token.active;
        session.user.name = token.name ?? session.user.name;
        session.user.email = token.email ?? session.user.email;
      }
      return session;
    },
  },
};
