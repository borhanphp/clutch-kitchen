"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ChefHat, Eye, EyeOff, Store } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { useT } from "@/components/i18n-provider";
import { api } from "@/lib/client-api";

const DEMO = [
  { role: "Owner", email: "owner@restaurant.com" },
  { role: "Manager", email: "manager@restaurant.com" },
  { role: "Cashier", email: "cashier@restaurant.com" },
];

type Restaurant = { id: string; name: string; slug: string };

export function LoginForm({ callbackUrl, showDemo, websiteUrl }: { callbackUrl: string; showDemo: boolean; websiteUrl: string }) {
  const router = useRouter();
  const t = useT();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Set when the login works in more than one restaurant: the person picks which one.
  const [restaurants, setRestaurants] = useState<Restaurant[] | null>(null);

  async function signInTo(orgId?: string) {
    setLoading(true);
    setError("");
    const result = await signIn("credentials", { login, password, orgId: orgId ?? "", redirect: false });
    if (result?.error === "CHOOSE_RESTAURANT") {
      const res = await api<{ restaurants: Restaurant[] }>("/api/login/restaurants", { body: { login, password } });
      setLoading(false);
      if (!res.ok) return setError(t(res.error));
      setRestaurants(res.data.restaurants);
      return;
    }
    if (!result || result.error) {
      setLoading(false);
      setError(
        !result?.error || result.error === "CredentialsSignin"
          ? t("Those sign-in details don't match.")
          : t(result.error),
      );
      return;
    }
    router.replace(callbackUrl);
    router.refresh();
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void signInTo();
  }

  if (restaurants) {
    return (
      <div className="w-full max-w-[380px]">
        <button
          type="button"
          onClick={() => {
            setRestaurants(null);
            setError("");
          }}
          className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> {t("Use a different account")}
        </button>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">{t("Which restaurant?")}</h1>
        <p className="mt-1 text-sm text-muted">{t("Your account works in more than one restaurant. Choose one.")}</p>
        <ul className="mt-8 space-y-2">
          {restaurants.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={loading}
                onClick={() => void signInTo(r.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left transition hover:border-ink disabled:opacity-60"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                  <Store className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.name}</span>
                  <span className="block truncate text-xs text-muted">{r.slug}</span>
                </span>
                <ArrowRight className="size-4 text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="w-full max-w-[380px]">
      <a href={websiteUrl} className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> {t("Home page")}
      </a>
      <div className="mb-8 flex items-center gap-2.5 lg:hidden">
        <div className="grid size-9 place-items-center rounded-lg bg-ember-500 text-white">
          <ChefHat className="size-5" aria-hidden />
        </div>
        <span className="font-semibold">Clutch Kitchen</span>
      </div>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em]">{t("Sign in")}</h1>
      <p className="mt-1 text-sm text-muted">{t("Use the account your manager set up for you.")}</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Field label={t("Mobile, email or username")} htmlFor="login">
          <Input
            id="login"
            type="text"
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            className="h-11"
          />
        </Field>
        <Field label={t("Password")} htmlFor="password">
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 pr-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t("Hide password") : t("Show password")}
              aria-pressed={showPassword}
              title={showPassword ? t("Hide password") : t("Show password")}
              className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-500"
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Field>
        {error ? (
          <p role="alert" className="rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad">
            {error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? t("Signing in…") : t("Sign in")}
          {!loading ? <ArrowRight className="size-4" aria-hidden /> : null}
        </Button>
      </form>

      {showDemo ? (
        <div className="mt-8 rounded-xl border border-dashed border-line-strong p-4">
          <p className="text-xs font-medium text-muted">
            {t("Development demo accounts · password")} <span className="num">password123</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DEMO.map((d) => (
              <button
                key={d.email}
                type="button"
                onClick={() => {
                  setLogin(d.email);
                  setPassword("password123");
                }}
                className="rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] hover:border-ink"
              >
                {t(d.role)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
