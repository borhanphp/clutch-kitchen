import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/format";
import type { T } from "@/lib/i18n";

export function Card({
  children,
  className,
  padded = true,
}: {
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-card border border-line bg-surface shadow-card",
        padded && "p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-ember-600">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {title}
        </h1>
        {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

type Variant = "primary" | "accent" | "secondary" | "danger" | "ghost";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-on-ink hover:bg-ink-2 shadow-sm",
  accent: "bg-ember-500 text-white hover:bg-ember-600 shadow-sm",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-sunken",
  danger: "bg-bad text-on-ink hover:brightness-90 shadow-sm",
  ghost: "text-ink-2 hover:bg-sunken",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-2.5 text-[13px] gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
  lg: "h-12 px-5 text-[15px] gap-2",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-lg font-medium transition-colors disabled:pointer-events-none disabled:opacity-45",
    variants[variant],
    sizes[size],
    className,
  );
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  icon: Icon,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
}) {
  return (
    <button className={buttonClass(variant, size, className)} {...props}>
      {Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "secondary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...rest
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
  target?: string;
  prefetch?: boolean;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {Icon ? <Icon className="size-4" aria-hidden /> : null}
      {children}
    </Link>
  );
}

const fieldBase =
  "w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none transition placeholder:text-faint focus:border-ink focus:ring-3 focus:ring-ink/10 disabled:bg-sunken disabled:text-muted";

export function Input({ className, onChange, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  // Number boxes: typing 250 into a box showing 0 gave "0250". Leading zeros go ("0.5" stays).
  const handle =
    props.type === "number" && onChange
      ? (e: React.ChangeEvent<HTMLInputElement>) => {
          const tidy = e.target.value.replace(/^(-?)0+(?=\d)/, "$1");
          if (tidy !== e.target.value) e.target.value = tidy;
          onChange(e);
        }
      : onChange;
  return <input className={cn(fieldBase, "h-9", className)} onChange={handle} {...props} />;
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldBase, "h-9 pr-8", className)} {...props}>
      {children}
    </select>
  );
}

export function TextArea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldBase, "py-2", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: React.ReactNode;
  /** Why the value cannot be saved; shown in place of the hint, so a greyed-out button is never unexplained. */
  error?: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-bad">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "accent" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-2",
  good: "bg-good-bg text-good",
  warn: "bg-warn-bg text-warn",
  bad: "bg-bad-bg text-bad",
  accent: "bg-ember-50 text-ember-700",
  info: "bg-info-bg text-info",
};

export function Badge({
  children,
  tone = "neutral",
  icon: Icon,
  className,
}: {
  children: React.ReactNode;
  tone?: Tone;
  icon?: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11.5px] font-medium",
        tones[tone],
        className,
      )}
    >
      {Icon ? <Icon className="size-3" aria-hidden /> : null}
      {children}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
      {Icon ? (
        <div className="mb-3 grid size-10 place-items-center rounded-full bg-sunken text-muted">
          <Icon className="size-5" aria-hidden />
        </div>
      ) : null}
      <p className="font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  icon: Icon,
  emphasis,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
  icon?: LucideIcon;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-card border p-4 shadow-card",
        emphasis ? "border-ink bg-ink text-on-ink" : "border-line bg-surface",
      )}
    >
      <div className="flex items-center justify-between">
        <p className={cn("text-[13px] font-medium", emphasis ? "text-on-ink/70" : "text-muted")}>
          {label}
        </p>
        {Icon ? (
          <Icon className={cn("size-4", emphasis ? "text-ember-500" : "text-faint")} aria-hidden />
        ) : null}
      </div>
      <p className="num mt-2 text-[24px] font-semibold leading-none tracking-tight">{value}</p>
      {sub ? (
        <p className={cn("mt-2 text-xs", emphasis ? "text-on-ink/60" : "text-muted")}>{sub}</p>
      ) : null}
    </div>
  );
}

export function TableWrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">{children}</table>
      </div>
    </div>
  );
}

export const th = "px-4 py-2.5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-muted";
export const td = "px-4 py-3 align-middle";
export const theadRow = "border-b border-line bg-sunken/60";
export const tbodyRow = "border-b border-line/70 last:border-0 hover:bg-paper/60";

export function Pagination({
  page,
  pageCount,
  hrefFor,
  total,
  noun,
  t,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
  total: number;
  noun?: string;
  t: T;
}) {
  if (total === 0) return null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted">
      <p>
        <span className="num text-ink">{total}</span> {noun ?? t("results")} ·{" "}
        {t("page {page} of {pages}", { page, pages: Math.max(pageCount, 1) })}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <ButtonLink href={hrefFor(page - 1)} size="sm" icon={ChevronLeft}>
            {t("Prev")}
          </ButtonLink>
        ) : null}
        {page < pageCount ? (
          <ButtonLink href={hrefFor(page + 1)} size="sm">
            {t("Next")} <ChevronRight className="size-4" aria-hidden />
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

export function Segmented({
  items,
  active,
}: {
  items: { id: string; label: string; href: string }[];
  active: string;
}) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5">
      {items.map((i) => (
        <Link
          key={i.id}
          href={i.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-[13px] font-medium transition",
            active === i.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function BarList({
  rows,
  format,
  empty = "Nothing yet",
}: {
  rows: { name: string; amount: number; sub?: string }[];
  format: (n: number) => string;
  empty?: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.amount), 1);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate text-ink-2">
              {r.name}
              {r.sub ? <span className="ml-1.5 text-faint">{r.sub}</span> : null}
            </span>
            <span className="num font-medium text-ink">{format(r.amount)}</span>
          </div>
          <div className="h-1.5 rounded-full bg-sunken">
            <div
              className="h-full rounded-full bg-chart-1"
              style={{ width: `${Math.max((r.amount / max) * 100, 2)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
