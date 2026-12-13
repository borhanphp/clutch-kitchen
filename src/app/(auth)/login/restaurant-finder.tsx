"use client";

import { useActionState } from "react";
import { ArrowLeft, ArrowRight, ChefHat } from "lucide-react";
import { Button, Field } from "@/components/ui";
import { findRestaurant, type FindState } from "./find-restaurant";

// The shared portal's sign-in step: staff name their restaurant, then sign in on its own domain.
export function RestaurantFinder({ domain, remembered, websiteUrl }: { domain: string; remembered?: string; websiteUrl: string }) {
  const [state, action, pending] = useActionState<FindState, FormData>(findRestaurant, { value: remembered ?? "" });

  return (
    <div lang="bn" className="w-full max-w-[400px]">
      <a href={websiteUrl} className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Clutch Kitchen ওয়েবসাইট
      </a>
      <div className="mb-8 flex items-center gap-2.5 lg:hidden">
        <div className="grid size-9 place-items-center rounded-lg bg-ember-500 text-white">
          <ChefHat className="size-5" aria-hidden />
        </div>
        <span className="font-semibold">Clutch Kitchen</span>
      </div>
      <h1 className="text-[28px] font-semibold tracking-[-0.02em]">আপনার রেস্টুরেন্ট</h1>
      <p className="mt-1 text-sm text-muted">রেস্টুরেন্টের আইডি দিন, তারপর নিজের অ্যাকাউন্টে সাইন ইন করুন।</p>

      <form action={action} className="mt-8 space-y-4">
        <Field
          label="রেস্টুরেন্ট আইডি"
          htmlFor="restaurant"
          hint="আইডিটা জানা না থাকলে রেস্টুরেন্টের মালিক বা ম্যানেজারকে জিজ্ঞেস করুন।"
        >
          <div className="flex h-11 items-stretch overflow-hidden rounded-lg border border-line-strong bg-surface transition focus-within:border-ink focus-within:ring-3 focus-within:ring-ink/10">
            <input
              id="restaurant"
              name="restaurant"
              type="text"
              required
              autoFocus
              autoComplete="organization"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="kacchi-ghor"
              defaultValue={state.value}
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? "restaurant-error" : undefined}
              className="min-w-0 flex-1 bg-transparent px-3 text-sm text-ink outline-none placeholder:text-faint"
            />
            <span className="grid place-items-center border-l border-line bg-sunken px-3 text-sm text-muted" aria-hidden>
              .{domain}
            </span>
          </div>
        </Field>
        {state.error ? (
          <p id="restaurant-error" role="alert" className="rounded-lg bg-bad-bg px-3 py-2 text-sm text-bad">
            {state.error}
          </p>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "খুঁজছি…" : "এগিয়ে যান"}
          {!pending ? <ArrowRight className="size-4" aria-hidden /> : null}
        </Button>
      </form>
    </div>
  );
}
