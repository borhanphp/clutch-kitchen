import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { getFreshUser } from "@/lib/user-cache";
import { matchAccounts, pickAccount } from "@/lib/login-accounts";
import { runAsTenant } from "@/lib/tenant";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      // The organization the account belongs to. On the app host it decides whose data every request sees.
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
        // Only when the login works in several restaurants: the one the person picked.
        orgId: { label: "Restaurant", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.login || !credentials.password) return null;
        // Every restaurant signs in here, so the login is looked up across all of them.
        const result = await matchAccounts(credentials.login, credentials.password);
        if (result.status === "locked") throw new Error("Too many attempts. Try again in 15 minutes.");
        if (result.status === "inactive") throw new Error("This account has been deactivated.");
        if (result.status === "none") return null;

        const pick = pickAccount(result.accounts, credentials.orgId || null);
        // The form then asks /api/login/restaurants which ones, and signs in again with the choice.
        if (pick.kind === "choose") throw new Error("CHOOSE_RESTAURANT");
        if (pick.kind === "none") return null;
        const a = pick.account;
        return { id: a.userId, orgId: a.orgId, email: a.email, name: a.name, role: a.role };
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
      // Re-read role and status so demotions and deactivations apply immediately. The lookup runs as the
      // session's organization, so an account that is not in it reads as gone.
      if (token.id && token.orgId) {
        const fresh = await runAsTenant({ orgId: token.orgId }, () => getFreshUser(token.id));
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
