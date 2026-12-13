"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ExternalLink,
  Flame,
  ImageIcon,
  ImagePlus,
  LayoutGrid,
  ListChecks,
  Pencil,
  Plus,
  Rows3,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
} from "lucide-react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n-provider";
import { ConfirmDialog, Modal } from "@/components/modal";
import { Badge, Button, ButtonLink, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/format";
import { uploadImage } from "@/lib/image-upload";

type Banner = {
  id: string;
  imageId: string;
  title: string | null;
  subtitle: string | null;
  buttonText: string | null;
  link: string;
  active: boolean;
};
type Kind = "PICKED" | "CATEGORY" | "SPECIALS" | "POPULAR";
type Layout = "ROW" | "GRID";
type Section = {
  id: string;
  title: string;
  subtitle: string | null;
  kind: Kind;
  categoryId: string | null;
  itemIds: string[];
  layout: Layout;
  active: boolean;
};
type Dish = { id: string; name: string; price: number; active: boolean; imageId: string | null };
type Category = { id: string; name: string; items: Dish[] };
type Tab = "banners" | "sections" | "photos";

type Props = {
  siteUrl: string;
  imageBase: string;
  websiteOn: boolean;
  banners: Banner[];
  sections: Section[];
  categories: Category[];
};

export function WebsiteClient({ siteUrl, imageBase, websiteOn, banners, sections, categories }: Props) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("banners");
  const dishes = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const withPhoto = dishes.filter((d) => d.imageId).length;
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "banners", label: t("Banners"), count: banners.length },
    { id: "sections", label: t("Food sections"), count: sections.length },
    { id: "photos", label: t("Dish photos"), count: withPhoto },
  ];

  return (
    <div>
      <PageHeader
        title={t("Website")}
        description={t("The front page of your restaurant's website: banners at the top, then rows of dishes, then the full menu.")}
        actions={
          <ButtonLink href={siteUrl} target="_blank" icon={ExternalLink}>
            {t("Open website")}
          </ButtonLink>
        }
      />

      {!websiteOn ? (
        <div className="mb-5 rounded-card border border-warn/30 bg-warn-bg px-4 py-3 text-[13.5px] text-warn">
          {t("Your website is switched off, so guests cannot see it yet.")}{" "}
          <Link href="/settings" className="font-medium underline underline-offset-2">
            {t("Turn on online ordering in Settings")}
          </Link>
        </div>
      ) : null}

      <div className="mb-5 inline-flex rounded-lg border border-line bg-sunken p-0.5" role="tablist">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition",
              tab === x.id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {x.label}
            <span className="num rounded bg-sunken px-1 text-[11px] text-muted">{x.count}</span>
          </button>
        ))}
      </div>

      {tab === "banners" ? <BannersPanel banners={banners} categories={categories} imageBase={imageBase} /> : null}
      {tab === "sections" ? <SectionsPanel sections={sections} categories={categories} /> : null}
      {tab === "photos" ? <PhotosPanel categories={categories} imageBase={imageBase} total={dishes.length} withPhoto={withPhoto} /> : null}
    </div>
  );
}

// ── Shared ──────────────────────────────────────────────────────────────────────────────────────────

function useReorder(list: "banners" | "sections") {
  const toast = useToast();
  const [moving, setMoving] = useState(false);
  return {
    moving,
    async move(ids: string[], index: number, by: -1 | 1) {
      const to = index + by;
      if (to < 0 || to >= ids.length) return;
      const next = [...ids];
      [next[index], next[to]] = [next[to], next[index]];
      setMoving(true);
      const res = await api("/api/site/order", { body: { list, ids: next }, refresh: true });
      setMoving(false);
      if (!res.ok) toast.error(res.error);
    },
  };
}

function RowActions({
  index,
  count,
  moving,
  active,
  onMove,
  onToggle,
  onEdit,
  onDelete,
}: {
  index: number;
  count: number;
  moving: boolean;
  active: boolean;
  onMove: (by: -1 | 1) => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <div className="flex items-center gap-0.5">
      <Button size="sm" variant="ghost" icon={ArrowUp} disabled={moving || index === 0} onClick={() => onMove(-1)} aria-label={t("Move up")} />
      <Button size="sm" variant="ghost" icon={ArrowDown} disabled={moving || index === count - 1} onClick={() => onMove(1)} aria-label={t("Move down")} />
      <Button size="sm" variant="ghost" icon={active ? EyeOff : Eye} onClick={onToggle} aria-label={active ? t("Hide") : t("Show")} title={active ? t("Hide") : t("Show")} />
      <Button size="sm" variant="ghost" icon={Pencil} onClick={onEdit} aria-label={t("Edit")} />
      <Button size="sm" variant="ghost" icon={Trash2} onClick={onDelete} aria-label={t("Remove")} />
    </div>
  );
}

// ── Banners ─────────────────────────────────────────────────────────────────────────────────────────

function BannersPanel({ banners, categories, imageBase }: { banners: Banner[]; categories: Category[]; imageBase: string }) {
  const t = useT();
  const toast = useToast();
  const [editing, setEditing] = useState<Banner | "new" | null>(null);
  const [removing, setRemoving] = useState<Banner | null>(null);
  const { moving, move } = useReorder("banners");
  const ids = banners.map((b) => b.id);
  const linkLabel = useLinkLabel(categories);

  async function toggle(b: Banner) {
    const res = await api(`/api/site/banners/${b.id}`, { method: "PATCH", body: { active: !b.active }, refresh: true });
    if (!res.ok) toast.error(res.error);
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13.5px] text-muted">
          {t("Slides at the top of the front page. They change every few seconds. Wide pictures work best (about 1600 × 600).")}
        </p>
        <Button icon={Plus} onClick={() => setEditing("new")}>
          {t("Banner")}
        </Button>
      </div>

      {banners.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title={t("No banners yet")}
          description={t("Add a picture of your best dish, a deal or your dining room. Without banners the website shows your restaurant's name.")}
          action={
            <Button icon={Plus} onClick={() => setEditing("new")}>
              {t("Add a banner")}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {banners.map((b, i) => (
            <li key={b.id} className={cn("overflow-hidden rounded-card border border-line bg-surface shadow-card", !b.active && "opacity-60")}>
              <div className="relative aspect-[16/6] bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by our own API, already sized */}
                <img src={`${imageBase}${b.imageId}`} alt="" className="size-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/20 to-transparent" />
                <div className="absolute inset-y-0 left-0 flex max-w-[75%] flex-col justify-center p-4 text-white">
                  {b.title ? <p className="text-[17px] font-semibold leading-tight">{b.title}</p> : null}
                  {b.subtitle ? <p className="mt-1 line-clamp-2 text-[12.5px] text-white/85">{b.subtitle}</p> : null}
                  {b.buttonText ? (
                    <span className="mt-2 w-fit rounded-full bg-white px-3 py-1 text-[11.5px] font-semibold text-ink">{b.buttonText}</span>
                  ) : null}
                </div>
                <span className="num absolute left-2 top-2 grid size-6 place-items-center rounded-full bg-black/55 text-[11.5px] font-semibold text-white">
                  {i + 1}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2 text-[12.5px] text-muted">
                  {!b.active ? <Badge tone="warn">{t("Hidden")}</Badge> : null}
                  <span className="truncate">{t("Opens: {target}", { target: linkLabel(b.link) })}</span>
                </div>
                <RowActions
                  index={i}
                  count={banners.length}
                  moving={moving}
                  active={b.active}
                  onMove={(by) => move(ids, i, by)}
                  onToggle={() => toggle(b)}
                  onEdit={() => setEditing(b)}
                  onDelete={() => setRemoving(b)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <BannerModal
          banner={editing === "new" ? null : editing}
          categories={categories}
          imageBase={imageBase}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove this banner?")}
        description={t("It disappears from the website straight away.")}
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api(`/api/site/banners/${removing.id}`, { method: "DELETE", refresh: true });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Banner removed"));
          setRemoving(null);
        }}
      />
    </div>
  );
}

function useLinkLabel(categories: Category[]) {
  const t = useT();
  return (link: string) => {
    const [kind, id] = link.split(":");
    if (kind === "category") return categories.find((c) => c.id === id)?.name ?? t("The menu");
    if (kind === "dish") return categories.flatMap((c) => c.items).find((d) => d.id === id)?.name ?? t("The menu");
    return t("The menu");
  };
}

function PicturePicker({
  imageId,
  imageBase,
  onUploaded,
  aspect,
  maxWidth,
  maxHeight,
}: {
  imageId: string | null;
  imageBase: string;
  onUploaded: (id: string) => void;
  aspect: string;
  maxWidth: number;
  maxHeight: number;
}) {
  const t = useT();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    const res = await uploadImage(file, maxWidth, maxHeight);
    setUploading(false);
    if (input.current) input.current.value = "";
    if (!res.ok) return toast.error(res.error);
    onUploaded(res.image.id);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={uploading}
        className={cn(
          "group relative grid w-full place-items-center overflow-hidden rounded-xl border border-dashed border-line-strong bg-sunken text-muted transition hover:border-ink",
          aspect,
        )}
      >
        {imageId ? (
          // eslint-disable-next-line @next/next/no-img-element -- served by our own API, already sized
          <img src={`${imageBase}${imageId}`} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
        <span
          className={cn(
            "relative flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-medium",
            imageId ? "bg-black/60 text-white opacity-0 transition group-hover:opacity-100" : "",
          )}
        >
          {uploading ? (
            t("Uploading…")
          ) : (
            <>
              <ImagePlus className="size-4" aria-hidden /> {imageId ? t("Change picture") : t("Choose a picture")}
            </>
          )}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => choose(e.target.files?.[0])}
      />
    </div>
  );
}

function BannerModal({
  banner,
  categories,
  imageBase,
  onClose,
}: {
  banner: Banner | null;
  categories: Category[];
  imageBase: string;
  onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [form, setForm] = useState({
    imageId: banner?.imageId ?? null,
    title: banner?.title ?? "",
    subtitle: banner?.subtitle ?? "",
    buttonText: banner?.buttonText ?? "",
    link: banner?.link ?? "menu",
    active: banner?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.imageId) return toast.error(t("Choose a picture"));
    setBusy(true);
    const res = await api(banner ? `/api/site/banners/${banner.id}` : "/api/site/banners", {
      method: banner ? "PATCH" : "POST",
      body: form,
      refresh: true,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Banner saved"));
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={banner ? t("Edit banner") : t("New banner")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button type="submit" form="banner-form" disabled={busy || !form.imageId}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </>
      }
    >
      <form id="banner-form" onSubmit={save} className="space-y-4">
        <Field label={t("Picture")} hint={t("Wide pictures work best (about 1600 × 600). Keep faces and food away from the left edge, where the text goes.")}>
          <PicturePicker
            imageId={form.imageId}
            imageBase={imageBase}
            onUploaded={(id) => set("imageId", id)}
            aspect="aspect-[16/6]"
            maxWidth={2000}
            maxHeight={1200}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Heading")} hint={t("Optional")}>
            <Input value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={80} placeholder={t("e.g. Friday biryani feast")} />
          </Field>
          <Field label={t("Button text")} hint={t("Leave empty for no button")}>
            <Input value={form.buttonText} onChange={(e) => set("buttonText", e.target.value)} maxLength={30} placeholder={t("e.g. Order now")} />
          </Field>
        </div>
        <Field label={t("Text under the heading")} hint={t("Optional")}>
          <Input value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} maxLength={160} />
        </Field>
        <Field label={t("Clicking the banner opens")}>
          <Select value={form.link} onChange={(e) => set("link", e.target.value)}>
            <option value="menu">{t("The menu")}</option>
            {categories.length ? (
              <optgroup label={t("A category")}>
                {categories.map((c) => (
                  <option key={c.id} value={`category:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {categories
              .filter((c) => c.items.length)
              .map((c) => (
                <optgroup key={c.id} label={t("A dish: {category}", { category: c.name })}>
                  {c.items.map((d) => (
                    <option key={d.id} value={`dish:${d.id}`}>
                      {d.name}
                    </option>
                  ))}
                </optgroup>
              ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
          {t("Show on the website")}
        </label>
      </form>
    </Modal>
  );
}

// ── Sections ────────────────────────────────────────────────────────────────────────────────────────

type T = ReturnType<typeof useT>;

const kinds = (t: T): { id: Kind; label: string; hint: string; icon: typeof Tag }[] => [
  { id: "PICKED", label: t("Dishes you pick"), hint: t("Choose the dishes and their order yourself."), icon: ListChecks },
  { id: "CATEGORY", label: t("A menu category"), hint: t("Every dish in one category, kept up to date."), icon: Tag },
  { id: "SPECIALS", label: t("Today's deals"), hint: t("Dishes with a special running right now. Hidden when none are."), icon: Sparkles },
  { id: "POPULAR", label: t("Best sellers"), hint: t("Your most ordered dishes of the last 30 days."), icon: Flame },
];

/** The title a new section of this kind starts with (a category section takes the category's name). */
const defaultTitle = (t: T, kind: Kind) => (kind === "SPECIALS" ? t("Today's deals") : kind === "POPULAR" ? t("Best sellers") : "");

function SectionsPanel({ sections, categories }: { sections: Section[]; categories: Category[] }) {
  const t = useT();
  const toast = useToast();
  const [editing, setEditing] = useState<Section | "new" | null>(null);
  const [removing, setRemoving] = useState<Section | null>(null);
  const { moving, move } = useReorder("sections");
  const ids = sections.map((s) => s.id);

  async function toggle(s: Section) {
    const res = await api(`/api/site/sections/${s.id}`, {
      method: "PATCH",
      body: { ...s, active: !s.active },
      refresh: true,
    });
    if (!res.ok) toast.error(res.error);
  }

  const what = (s: Section) => {
    if (s.kind === "PICKED") return t(s.itemIds.length === 1 ? "{n} dish" : "{n} dishes", { n: s.itemIds.length });
    if (s.kind === "CATEGORY") return categories.find((c) => c.id === s.categoryId)?.name ?? t("Category removed");
    return kinds(t).find((k) => k.id === s.kind)!.label;
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13.5px] text-muted">
          {t("Rows of dishes on the front page, in this order, before the full menu. A section with no dishes to show is left out.")}
        </p>
        <Button icon={Plus} onClick={() => setEditing("new")}>
          {t("Section")}
        </Button>
      </div>

      {sections.length === 0 ? (
        <EmptyState
          icon={Rows3}
          title={t("No food sections yet")}
          description={t("Try “Best sellers” and “Today's deals”: they fill themselves. Or pick your chef's favourites.")}
          action={
            <Button icon={Plus} onClick={() => setEditing("new")}>
              {t("Add a section")}
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
          {sections.map((s, i) => {
            const Icon = kinds(t).find((k) => k.id === s.kind)!.icon;
            return (
              <li key={s.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !s.active && "opacity-60")}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ember-50 text-ember-700">
                  <Icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {s.title}
                    {!s.active ? <Badge tone="warn">{t("Hidden")}</Badge> : null}
                  </p>
                  <p className="truncate text-[12.5px] text-muted">
                    {what(s)} · {s.layout === "ROW" ? t("One row, scrolls sideways") : t("Grid")}
                    {s.subtitle ? ` · ${s.subtitle}` : ""}
                  </p>
                </div>
                <RowActions
                  index={i}
                  count={sections.length}
                  moving={moving}
                  active={s.active}
                  onMove={(by) => move(ids, i, by)}
                  onToggle={() => toggle(s)}
                  onEdit={() => setEditing(s)}
                  onDelete={() => setRemoving(s)}
                />
              </li>
            );
          })}
        </ul>
      )}

      {editing ? <SectionModal section={editing === "new" ? null : editing} categories={categories} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t("Remove “{name}”?", { name: removing?.title ?? "" })}
        description={t("The dishes stay on the menu. Only this row leaves the front page.")}
        confirmLabel={t("Remove")}
        danger
        onConfirm={async () => {
          if (!removing) return;
          const res = await api(`/api/site/sections/${removing.id}`, { method: "DELETE", refresh: true });
          if (!res.ok) return toast.error(res.error);
          toast.success(t("Section removed"));
          setRemoving(null);
        }}
      />
    </div>
  );
}

function SectionModal({ section, categories, onClose }: { section: Section | null; categories: Category[]; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { fmt } = useApp();
  const [form, setForm] = useState({
    title: section?.title ?? "",
    subtitle: section?.subtitle ?? "",
    kind: section?.kind ?? ("PICKED" as Kind),
    categoryId: section?.categoryId ?? categories[0]?.id ?? null,
    itemIds: section?.itemIds ?? ([] as string[]),
    layout: section?.layout ?? ("ROW" as Layout),
    active: section?.active ?? true,
  });
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dishById = useMemo(() => new Map(categories.flatMap((c) => c.items.map((d) => [d.id, d] as const))), [categories]);
  const q = query.trim().toLowerCase();

  function pickKind(kind: Kind) {
    setForm((f) => {
      // Fill an empty title (or one we filled) with a sensible one for the new kind.
      const ours =
        !f.title || (["SPECIALS", "POPULAR"] as const).some((k) => defaultTitle(t, k) === f.title) || categories.some((c) => c.name === f.title);
      const suggested = kind === "CATEGORY" ? (categories.find((c) => c.id === f.categoryId)?.name ?? "") : defaultTitle(t, kind);
      return { ...f, kind, title: ours ? suggested || f.title : f.title };
    });
  }

  const toggleDish = (id: string) =>
    set("itemIds", form.itemIds.includes(id) ? form.itemIds.filter((x) => x !== id) : [...form.itemIds, id]);

  const problem =
    !form.title.trim()
      ? t("Give the section a title")
      : form.kind === "PICKED" && form.itemIds.length === 0
        ? t("Pick at least one dish")
        : form.kind === "CATEGORY" && !form.categoryId
          ? t("Choose a category")
          : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem) return toast.error(problem);
    setBusy(true);
    const res = await api(section ? `/api/site/sections/${section.id}` : "/api/site/sections", {
      method: section ? "PATCH" : "POST",
      body: form,
      refresh: true,
    });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    toast.success(t("Section saved"));
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={section ? t("Edit section") : t("New section")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("Cancel")}
          </Button>
          <Button type="submit" form="section-form" disabled={busy || !!problem}>
            {busy ? t("Saving…") : t("Save")}
          </Button>
        </>
      }
    >
      <form id="section-form" onSubmit={save} className="space-y-4">
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-2">{t("Which dishes")}</p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
            {kinds(t).map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={form.kind === k.id}
                onClick={() => pickKind(k.id)}
                className={cn(
                  "flex gap-3 rounded-xl border p-3 text-left transition",
                  form.kind === k.id ? "border-ink bg-sunken" : "border-line hover:border-line-strong",
                )}
              >
                <k.icon className="mt-0.5 size-4 shrink-0 text-ember-600" aria-hidden />
                <span>
                  <span className="block text-[13.5px] font-medium">{k.label}</span>
                  <span className="block text-[12px] text-muted">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Title")}>
            <Input value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={60} placeholder={t("e.g. Chef's picks")} />
          </Field>
          <Field label={t("Text under the title")} hint={t("Optional")}>
            <Input value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} maxLength={120} />
          </Field>
        </div>

        {form.kind === "CATEGORY" ? (
          <Field label={t("Category")}>
            <Select
              value={form.categoryId ?? ""}
              onChange={(e) => {
                const next = categories.find((c) => c.id === e.target.value);
                setForm((f) => ({
                  ...f,
                  categoryId: e.target.value,
                  title: !f.title || categories.some((c) => c.name === f.title) ? (next?.name ?? f.title) : f.title,
                }));
              }}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        {form.kind === "PICKED" ? (
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium text-ink-2">
                {t("Dishes")}{" "}
                <span className="num font-normal text-muted">
                  ({t("{n} chosen", { n: form.itemIds.length })})
                </span>
              </p>
              <label className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search")} className="h-8 w-44 pl-8 text-[13px]" aria-label={t("Search")} />
              </label>
            </div>
            {form.itemIds.length ? (
              <ol className="mb-2 flex flex-wrap gap-1.5">
                {form.itemIds.map((id, n) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => toggleDish(id)}
                      className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-on-ink hover:bg-ink-2"
                      title={t("Remove")}
                    >
                      <span className="num opacity-60">{n + 1}.</span> {dishById.get(id)?.name ?? t("Removed dish")} ×
                    </button>
                  </li>
                ))}
              </ol>
            ) : null}
            <div className="max-h-64 overflow-y-auto rounded-xl border border-line">
              {categories.map((c) => {
                const shown = c.items.filter((d) => !q || d.name.toLowerCase().includes(q));
                if (!shown.length) return null;
                return (
                  <div key={c.id}>
                    <p className="sticky top-0 bg-sunken px-3 py-1.5 text-[11.5px] font-semibold uppercase tracking-wide text-muted">{c.name}</p>
                    {shown.map((d) => (
                      <label key={d.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-[13.5px] hover:bg-paper">
                        <input type="checkbox" checked={form.itemIds.includes(d.id)} onChange={() => toggleDish(d.id)} />
                        <span className={cn("flex-1", !d.active && "text-muted")}>
                          {d.name}
                          {!d.active ? <span className="ml-1.5 text-[11.5px]">({t("Off the menu")})</span> : null}
                        </span>
                        <span className="num text-muted">{fmt.money(d.price)}</span>
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-muted">{t("Dishes show in the order you pick them.")}</p>
          </div>
        ) : null}

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-2">{t("Layout")}</p>
          <div className="inline-flex rounded-lg border border-line bg-sunken p-0.5" role="radiogroup">
            {(
              [
                ["ROW", t("One row, scrolls sideways"), Rows3],
                ["GRID", t("Grid"), LayoutGrid],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={form.layout === id}
                onClick={() => set("layout", id)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition",
                  form.layout === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                <Icon className="size-3.5" aria-hidden /> {label}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
          {t("Show on the website")}
        </label>
      </form>
    </Modal>
  );
}

// ── Dish photos ─────────────────────────────────────────────────────────────────────────────────────

function PhotosPanel({
  categories,
  imageBase,
  total,
  withPhoto,
}: {
  categories: Category[];
  imageBase: string;
  total: number;
  withPhoto: number;
}) {
  const t = useT();
  const toast = useToast();
  const { fmt } = useApp();
  const [query, setQuery] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const q = query.trim().toLowerCase();

  function pick(dishId: string) {
    target.current = dishId;
    input.current?.click();
  }

  async function chosen(file: File | undefined) {
    const dishId = target.current;
    if (input.current) input.current.value = "";
    if (!file || !dishId) return;
    setWorking(dishId);
    const up = await uploadImage(file, 1000, 1000);
    if (!up.ok) {
      setWorking(null);
      return toast.error(up.error);
    }
    const res = await api("/api/site/photos", { method: "PUT", body: { menuItemId: dishId, imageId: up.image.id }, refresh: true });
    setWorking(null);
    if (!res.ok) toast.error(res.error);
  }

  async function remove(dishId: string) {
    setWorking(dishId);
    const res = await api("/api/site/photos", { method: "PUT", body: { menuItemId: dishId, imageId: null }, refresh: true });
    setWorking(null);
    if (!res.ok) toast.error(res.error);
  }

  const shown = categories
    .map((c) => ({ ...c, items: c.items.filter((d) => (!q || d.name.toLowerCase().includes(q)) && (!missingOnly || !d.imageId)) }))
    .filter((c) => c.items.length);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-muted">
          {t("{done} of {total} dishes have a photo. Square photos look best; guests see them on every dish card.", { done: withPhoto, total })}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
            {t("Only dishes without a photo")}
          </label>
          <label className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search dishes")} className="w-52 pl-8" aria-label={t("Search dishes")} />
          </label>
        </div>
      </div>

      {total === 0 ? (
        <EmptyState icon={ImageIcon} title={t("No dishes yet")} description={t("Add dishes on the Menu page first.")} />
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{missingOnly && !q ? t("Every dish has a photo.") : t("No dishes match.")}</p>
      ) : (
        <div className="space-y-6">
          {shown.map((c) => (
            <section key={c.id}>
              <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">{c.name}</h2>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
                {c.items.map((d) => (
                  <li key={d.id} className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
                    <button
                      type="button"
                      onClick={() => pick(d.id)}
                      disabled={working === d.id}
                      className="group relative grid aspect-square w-full place-items-center bg-sunken text-muted"
                      aria-label={d.imageId ? t("Change the photo of {name}", { name: d.name }) : t("Add a photo of {name}", { name: d.name })}
                    >
                      {d.imageId ? (
                        // eslint-disable-next-line @next/next/no-img-element -- served by our own API, already sized
                        <img src={`${imageBase}${d.imageId}`} alt="" className="absolute inset-0 size-full object-cover" />
                      ) : null}
                      <span
                        className={cn(
                          "relative flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium",
                          d.imageId && working !== d.id ? "bg-black/60 text-white opacity-0 transition group-hover:opacity-100" : "",
                          working === d.id && "bg-black/60 text-white",
                        )}
                      >
                        {working === d.id ? (
                          t("Uploading…")
                        ) : (
                          <>
                            <Upload className="size-3.5" aria-hidden /> {d.imageId ? t("Change") : t("Add photo")}
                          </>
                        )}
                      </span>
                    </button>
                    <div className="flex items-start gap-1 p-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{d.name}</p>
                        <p className="num text-[12px] text-muted">{fmt.money(d.price)}</p>
                      </div>
                      {d.imageId ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Trash2}
                          disabled={working === d.id}
                          onClick={() => remove(d.id)}
                          aria-label={t("Remove the photo of {name}", { name: d.name })}
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => chosen(e.target.files?.[0])}
      />
    </div>
  );
}
