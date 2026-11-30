"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  BarChart3,
  Boxes,
  ChefHat,
  ClipboardList,
  CookingPot,
  History,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  Moon,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Truck,
  UserCircle,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useT } from "@/components/i18n-provider";
import { useTheme } from "@/components/theme";
import { cn, enumLabel } from "@/lib/format";
import type { Capability } from "@/lib/permissions";

type NavItem = { href: string; label: string; icon: LucideIcon; capability?: Capability };

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Service",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/pos", label: "Point of sale", icon: ShoppingBag, capability: "pos" },
      { href: "/orders", label: "Orders", icon: ReceiptText, capability: "orders:view" },
      { href: "/kitchen", label: "Kitchen display", icon: ChefHat, capability: "kitchen" },
    ],
  },
  {
    label: "Back of house",
    items: [
      { href: "/menu", label: "Menu", icon: UtensilsCrossed, capability: "menu:view" },
      { href: "/inventory", label: "Inventory", icon: Boxes, capability: "inventory:view" },
      { href: "/manual-usage", label: "Manual usage", icon: CookingPot, capability: "inventory:usage" },
      { href: "/purchases", label: "Deliveries", icon: ClipboardList, capability: "inventory:view" },
      { href: "/suppliers", label: "Suppliers", icon: Truck, capability: "suppliers" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/expenses", label: "Expenses", icon: Wallet, capability: "expenses" },
      { href: "/reports", label: "Reports", icon: BarChart3, capability: "reports:today" },
    ],
  },
  {
    label: "Admin",
    items: [
      { href: "/staff", label: "Staff", icon: Users, capability: "staff" },
      { href: "/audit", label: "Audit log", icon: History, capability: "audit" },
      { href: "/settings", label: "Settings", icon: Settings, capability: "settings" },
    ],
  },
];

function NavContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user, settings, can } = useApp();
  const t = useT();
  const { resolved, setTheme } = useTheme();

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

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {groups.map((group) => {
          const visible = group.items.filter((i) => !i.capability || can(i.capability));
          if (!visible.length) return null;
          return (
            <div key={group.label}>
              <p className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-faint">
                {t(group.label)}
              </p>
              <ul className="space-y-0.5">
                {visible.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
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
        <Link
          href="/account"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-sunken"
        >
          <div className="grid size-8 place-items-center rounded-full bg-ink text-[12px] font-semibold text-on-ink">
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
          <UserCircle className="size-4 text-faint" aria-hidden />
        </Link>
        <button
          onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
          className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-muted hover:bg-sunken hover:text-ink"
        >
          {resolved === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
          {resolved === "dark" ? t("Light mode") : t("Dark mode")}
        </button>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="mt-1 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-muted hover:bg-sunken hover:text-ink"
        >
          <LogOut className="size-4" aria-hidden />
          {t("Sign out")}
        </button>
      </div>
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
