"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2 } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Select } from "@/components/ui";

/** "Which branch" picker for reports and history pages; writes ?branch=<id|all>. */
export function BranchFilter({
  branches,
  selected,
  allowAll = true,
}: {
  branches: { id: string; name: string }[];
  selected: string;
  allowAll?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  if (branches.length < 2) return null;

  function pick(value: string) {
    const next = new URLSearchParams(params.toString());
    next.set("branch", value);
    next.delete("page");
    router.push(`${pathname}?${next}`);
  }

  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{t("Branch")}</span>
      <Building2 className="pointer-events-none absolute left-2.5 size-4 text-faint" aria-hidden />
      <Select value={selected} onChange={(e) => pick(e.target.value)} className="w-auto pl-8">
        {allowAll ? <option value="all">{t("All branches")}</option> : null}
        {branches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </Select>
    </label>
  );
}
