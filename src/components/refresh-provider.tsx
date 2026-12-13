"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setPageRefresher } from "@/lib/client-api";

/**
 * Lets api(..., { refresh: true }) wait for the page's fresh data. router.refresh() on its own returns at
 * once and the page catches up seconds later: in between staff saw the old list ("0 items" just after
 * adding one) and could press the same button again and save twice. A thin bar shows while it reloads.
 */
export function RefreshProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const waiting = useRef<(() => void)[]>([]);

  useEffect(() => {
    if (pending || !waiting.current.length) return;
    const done = waiting.current;
    waiting.current = [];
    done.forEach((resolve) => resolve());
  }, [pending]);

  useEffect(
    () =>
      setPageRefresher(
        () =>
          new Promise<void>((resolve) => {
            // Never leave a button stuck if the refresh is lost (say, the page was left meanwhile).
            const timer = setTimeout(resolve, 15_000);
            waiting.current.push(() => {
              clearTimeout(timer);
              resolve();
            });
            startTransition(() => router.refresh());
          }),
      ),
    [router],
  );

  return (
    <>
      {pending ? (
        <div className="no-print fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden bg-ember-100" role="progressbar" aria-busy="true">
          <div className="h-full w-1/3 animate-[refresh_1.1s_ease-in-out_infinite] bg-ember-500" />
        </div>
      ) : null}
      {children}
    </>
  );
}
