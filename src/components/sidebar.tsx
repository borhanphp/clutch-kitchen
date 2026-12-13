"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  CreditCard,
  Globe,
  Store,
  ChefHat,
  ChevronsUpDown,
  ClipboardList,
  Contact,
  CookingPot,
  FileText,
  History,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  Moon,
  PanelsTopLeft,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Truck,
  UserCircle,
  Users,
  UtensilsCrossed,
  Vault,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { useTheme } from "@/components/theme";
import { cn, enumLabel } from "@/lib/format";
import type { Capability } from "@/lib/permissions";
import type { Feature } from "@/lib/plans";
import { api } from "@/lib/client-api";
import { useToast } from "@/components/toast";

type NavItem = { href: string; label: string; icon: LucideIcon; capability?: Capability; feature?: Feature };

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Service",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/pos", label: "Point of sale", icon: ShoppingBag, capability: "pos" },
      { href: "/tables", label: "Tables", icon: LayoutGrid, capability: "pos" },
      { href: "/orders", label: "Orders", icon: ReceiptText, capability: "orders:view" },
      { href: "/online-orders", label: "Online orders", icon: Store, capability: "pos", feature: "storefront" },
      { href: "/customers", label: "Customers", icon: Contact, capability: "orders:view" },
      { href: "/kitchen", label: "Kitchen display", icon: ChefHat, capability: "kitchen" },
    ],
  },
  {
    label: "Back of house",
    items: [
      { href: "/menu", label: "Menu", icon: UtensilsCrossed, capability: "menu:view" },
      { href: "/website", label: "Website", icon: PanelsTopLeft, capability: "menu:edit", feature: "storefront" },
      { href: "/inventory", label: "Inventory", icon: Boxes, capability: "inventory:view" },
      { href: "/manual-usage", label: "Manual usage", icon: CookingPot, capability: "inventory:usage" },
      { href: "/purchases/orders", label: "Purchase orders", icon: FileText, capability: "inventory:view" },
      { href: "/purchases", label: "Deliveries", icon: ClipboardList, capability: "inventory:view" },
      { href: "/inventory/transfers", label: "Stock transfers", icon: ArrowLeftRight, capability: "inventory:view" },
      { href: "/suppliers", label: "Suppliers", icon: Truck, capability: "suppliers" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/shifts", label: "Shifts", icon: Vault, capability: "pos" },
      { href: "/expenses", label: "Expenses", icon: Wallet, capability: "expenses" },
      { href: "/reports", label: "Reports", icon: BarChart3, capability: "reports:today" },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/staff", label: "Staff", icon: Users, capability: "staff" },
      { href: "/branches", label: "Branches", icon: Building2, capability: "branches" },
      { href: "/domains", label: "Domains", icon: Globe, capability: "domains" },
      { href: "/billing", label: "Billing", icon: CreditCard, capability: "billing" },
      { href: "/audit", label: "Audit log", icon: History, capability: "audit" },
      { href: "/settings", label: "Settings", icon: Settings, capability: "settings" },
    ],
  },
];

function NavContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { settings, can, has } = useApp();
  const t = useT();
  // The most specific matching link is the active one (Purchase orders, not Deliveries, on /purchases/orders).
  const activeHref = groups
    .flatMap((g) => g.items)
    .filter((i) => pathname === i.href || pathname.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 pb-4 pt-5">
        <div className="grid size-8 place-items-center rounded-lg bg-ember-500 text-white shadow-sm">
          <ChefHat className="size-[18px]" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold leading-tight tracking-tight">
            {settings.restaurantName}
          </p>
          {settings.restaurantName !== "Clutch Kitchen" ? <p className="text-[11px] text-muted">Clutch Kitchen</p> : null}
        </div>
      </div>

      <BranchSwitcher />

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {groups.map((group) => {
          const visible = group.items.filter(
            (i) => (!i.capability || can(i.capability)) && (!i.feature || has(i.feature)),
          );
          if (!visible.length) return null;
          return (
            <div key={group.label}>
              <p className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-faint">
                {t(group.label)}
              </p>
              <ul className="space-y-0.5">
                {visible.map((item) => {
                  const active = item.href === activeHref;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-[13.5px] transition",
                          active
                            ? "bg-surface font-medium text-ink shadow-card ring-1 ring-line"
                            : "text-ink-2 hover:bg-sunken hover:text-ink",
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4",
                            active ? "text-ember-500" : "text-faint group-hover:text-ink-2",
                          )}
                          aria-hidden
                        />
                        {t(item.label)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-line p-3">
        <ProfileMenu onNavigate={onNavigate} />
      </div>
    </div>
  );
}

/** Picks the branch this browser works in. Hidden for users with a single branch. */
function BranchSwitcher() {
  const { branches, branch } = useApp();
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (branches.length < 2 || !branch) return null;

  async function pick(id: string) {
    setBusy(true);
    const res = await api("/api/branch", { body: { branchId: id } });
    if (!res.ok) {
      setBusy(false);
      return toast.error(res.error);
    }
    // A full reload: open tickets, tabs and stock on screen all belong to the old branch.
    window.location.reload();
  }

  return (
    <div className="px-3 pb-2">
      <label className="relative block">
        <span className="sr-only">{t("Branch")}</span>
        <Building2 className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <select
          value={branch.id}
          disabled={busy}
          onChange={(e) => pick(e.target.value)}
          className="w-full appearance-none rounded-lg border border-line bg-surface py-[7px] pl-8 pr-8 text-[13px] font-medium shadow-card focus:outline-none focus:ring-2 focus:ring-ember-500/40"
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
      </label>
    </div>
  );
}

const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-ink-2 hover:bg-sunken hover:text-ink";

function ProfileMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useApp();
  const t = useT();
  const { resolved, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {open ? (
        <div
          role="menu"
          className="animate-pop absolute inset-x-0 bottom-full z-20 mb-1 rounded-xl border border-line bg-surface p-1 shadow-pop"
        >
          <Link
            href="/account"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className={menuItemClass}
          >
            <UserCircle className="size-4 text-faint" aria-hidden />
            {t("My account")}
          </Link>
          <button
            role="menuitem"
            onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            className={menuItemClass}
          >
            {resolved === "dark" ? (
              <Sun className="size-4 text-faint" aria-hidden />
            ) : (
              <Moon className="size-4 text-faint" aria-hidden />
            )}
            {resolved === "dark" ? t("Light mode") : t("Dark mode")}
          </button>
          <div className="my-1 border-t border-line" />
          <button
            role="menuitem"
            onClick={() => signOut({ callbackUrl: "/login" })}
            className={menuItemClass}
          >
            <LogOut className="size-4 text-faint" aria-hidden />
            {t("Sign out")}
          </button>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-sunken",
          open && "bg-sunken",
        )}
      >
        <div className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-semibold text-on-ink">
          {user.name
            .split(" ")
            .map((p) => p[0])
            .slice(0, 2)
            .join("")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{user.name}</p>
          <p className="flex items-center gap-1 text-[11.5px] text-muted">
            {user.role === "OWNER" ? <ShieldCheck className="size-3" aria-hidden /> : null}
            {t(enumLabel(user.role))}
          </p>
        </div>
        <ChevronsUpDown className="size-4 text-faint" aria-hidden />
      </button>
    </div>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { settings } = useApp();
  const t = useT();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <aside className="no-print sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-line bg-paper lg:block">
        <NavContent />
      </aside>

      <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur lg:hidden">
        <button
          onClick={() => setOpen(true)}
          className="-ml-1 rounded-md p-1.5 hover:bg-sunken"
          aria-label={t("Open navigation")}
        >
          <MenuIcon className="size-5" />
        </button>
        <p className="truncate font-semibold tracking-tight">{settings.restaurantName}</p>
      </header>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] bg-paper shadow-pop">
            <button
              onClick={() => setOpen(false)}
              className="absolute right-3 top-5 rounded-md p-1 text-muted hover:bg-sunken"
              aria-label={t("Close navigation")}
            >
              <X className="size-4" />
            </button>
            <NavContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}
    </>
  );
}
