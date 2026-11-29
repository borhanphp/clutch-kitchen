"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChefHat } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";

const DEMO = [
  { role: "Owner", email: "owner@restaurant.com" },
  { role: "Manager", email: "manager@restaurant.com" },
  { role: "Cashier", email: "cashier@restaurant.com" },
];

export function LoginForm({ callbackUrl, showDemo }: { callbackUrl: string; showDemo: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const result = await signIn("credentials", { email, password, redirect: false });
    if (!result || result.error) {
      setLoading(false);
      setError(
        !result?.error || result.error === "CredentialsSignin"
          ? "That email and password don't match."
          : result.error,
      );
      return;
    }
    router.replace(callbackUrl);
    router.refresh();
  }

  return (
    <div className="w-full max-w-[380px]">
      <div className="mb-8 flex items-center gap-2.5 lg:hidden">
        <div className="grid size-9 place-items-center rounded-lg bg-ember-500 text-white">
          <ChefHat className="size-5" aria-hidden />
        </div>
        <span className="font-semibold">Clutch Kitchen</span>
      </div>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Sign in</h1>
      <p className="mt-1 text-sm text-muted">Use the account your manager set up for you.</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11"
          />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11"
          />
        </Field>
        {error ? (
          <p role="alert" className="rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
          {!loading ? <ArrowRight className="size-4" aria-hidden /> : null}
        </Button>
      </form>

      {showDemo ? (
        <div className="mt-8 rounded-xl border border-dashed border-line-strong p-4">
          <p className="text-xs font-medium text-muted">
            Development demo accounts · password <span className="num">password123</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DEMO.map((d) => (
              <button
                key={d.email}
                type="button"
                onClick={() => {
                  setEmail(d.email);
                  setPassword("password123");
                }}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] hover:border-ink"
              >
                {d.role}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
