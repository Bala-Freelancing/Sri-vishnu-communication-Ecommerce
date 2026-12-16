import { useState } from "react";
import { Link } from "react-router";
import { bannerStatus, type Banner, type BannerKind, type BannerStatus } from "../../shared/banners";
import { HERO_MAX_SHOWN, type HeroSlide } from "../../shared/hero";
import { formatIst } from "../../shared/ist";
import { Alert, Badge, Button, Card, HeaderLink, PageHeader, Spinner } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

const STATUS: Record<BannerStatus, { label: string; tone: "green" | "blue" | "amber" | "slate" }> = {
  live: { label: "Live", tone: "green" },
  scheduled: { label: "Scheduled", tone: "blue" },
  expired: { label: "Ended", tone: "amber" },
  hidden: { label: "Hidden", tone: "slate" },
};

function schedule(b: Pick<Banner, "launchAt" | "showFrom" | "showUntil">): string {
  const parts: string[] = [];
  if (b.launchAt) parts.push(`Launch ${formatIst(b.launchAt)}`);
  if (b.showFrom) parts.push(`Shows from ${formatIst(b.showFrom)}`);
  if (b.showUntil) parts.push(`Hides ${formatIst(b.showUntil)}`);
  return parts.join(" · ");
}

/** The fields a top banner slide is saved with, from the slide itself: used to switch it on or off. */
const heroFields = (h: HeroSlide) => ({
  productId: h.productId,
  imageKey: h.imageKey,
  imageTallKey: h.imageTallKey,
  imageAlt: h.imageAlt,
  headline: h.headline,
  subtext: h.subtext,
  buttonLabel: h.buttonLabel,
  link: h.link,
  isActive: h.isActive,
  showFrom: h.showFrom,
  showUntil: h.showUntil,
  updatedAt: h.updatedAt,
});

/** The carousel at the top of the home page: the owner's pictures and products, in order. */
function TopBannerSection() {
  const { data, error, loading, reload } = useFetch<HeroSlide[]>("/hero");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [now] = useState(() => Date.now());

  async function run(action: () => Promise<unknown>) {
    setMessage(null);
    setBusy(true);
    try {
      await action();
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && err.code === "CONFLICT") reload();
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  function move(index: number, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((h) => h.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => api("/hero/order", { method: "PUT", body: { ids } }));
  }

  const showing = (data ?? []).filter((h) => bannerStatus(h, now) === "live" && (h.kind === "post" || h.productPublished)).length;
  return (
    <div>
      <div className="mb-3">
        <h2 className="text-lg font-semibold text-[var(--ui-ink)]">Top banner</h2>
        <p className="mt-0.5 text-sm text-[var(--ui-ink-3)]">
          The big carousel at the top of the home page: your own pictures and products, in this order (up to {HERO_MAX_SHOWN} at a time).
          {data && showing === 0 && " None is showing now, so the shop's nine category banners fill it."}
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <Card>
          <p className="text-neutral-600">No banners yet. Add a picture or a product to put it at the top of the home page.</p>
        </Card>
      )}
      {data && data.length > 0 && (
        <ul className="space-y-3">
          {data.map((h, i) => {
            const status = STATUS[bannerStatus(h, now)];
            const name = h.kind === "product" ? (h.productName ?? "Product") : h.headline || h.imageAlt || "Picture";
            const notes = [h.kind === "product" ? "Product" : "Picture", h.kind === "post" && h.link ? `Opens ${h.link}` : "", schedule({ launchAt: null, showFrom: h.showFrom, showUntil: h.showUntil })].filter(Boolean).join(" · ");
            return (
              <li key={h.id}>
                <Card className="flex flex-wrap items-center gap-4">
                  <div className="h-16 w-28 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                    {h.imageKey && <img src={`/media/${h.imageKey}`} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link to={`/top-banner/${h.id}`} className="font-semibold text-neutral-900 hover:underline">
                        {name}
                      </Link>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {h.kind === "product" && !h.productPublished && <Badge tone="amber">Product not published: not shown</Badge>}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-neutral-500">{notes}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} up`}>
                      Up
                    </Button>
                    <Button variant="secondary" disabled={busy || i === data.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} down`}>
                      Down
                    </Button>
                    <Button variant={h.isActive ? "secondary" : "primary"} disabled={busy} onClick={() => void run(() => api(`/hero/${h.id}`, { method: "PUT", body: { ...heroFields(h), isActive: !h.isActive } }))}>
                      {h.isActive ? "Switch off" : "Switch on"}
                    </Button>
                    <Link to={`/top-banner/${h.id}`} className="rounded-full px-3 py-2 text-sm font-medium text-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)]">
                      Edit
                    </Link>
                    {confirming === h.id ? (
                      <>
                        <Button variant="danger" loading={busy} onClick={() => void run(() => api(`/hero/${h.id}`, { method: "DELETE" }))}>
                          Yes, delete
                        </Button>
                        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" disabled={busy} onClick={() => setConfirming(h.id)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The fields a banner is saved with, from the banner itself: used to switch it on or off. */
const bannerFields = (b: Banner) => ({
  headline: b.headline,
  subtext: b.subtext,
  launchAt: b.launchAt,
  productId: b.productId,
  theme: b.theme,
  imageKey: b.imageKey,
  imageAlt: b.imageAlt,
  videoKey: b.videoKey,
  isActive: b.isActive,
  showFrom: b.showFrom,
  showUntil: b.showUntil,
  updatedAt: b.updatedAt,
});

function BannerSection({ kind }: { kind: BannerKind }) {
  const launch = kind === "launch";
  const base = launch ? "/launches" : "/banners";
  const { data, error, loading, reload } = useFetch<Banner[]>(`/banners?kind=${kind}`);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  // Read once when the page opens: statuses are as of then.
  const [now] = useState(() => Date.now());

  async function run(action: () => Promise<unknown>) {
    setMessage(null);
    setBusy(true);
    try {
      await action();
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && err.code === "CONFLICT") reload();
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  function move(index: number, by: -1 | 1) {
    if (!data) return;
    const ids = data.map((b) => b.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void run(() => api("/banners/order", { method: "PUT", body: { kind, ids } }));
  }

  return (
    <div>
      <div className="mb-3">
        <h2 className="text-lg font-semibold text-[var(--ui-ink)]">{launch ? "New launch" : "Ad photo for normal days"}</h2>
        <p className="mt-0.5 text-sm text-[var(--ui-ink-3)]">
          {launch
            ? "A new model to pre-book. Switch it on when a launch is coming: it shows under the showroom photo with a Pre-book now button, in place of the ad photo. Switch it off when the launch is over."
            : "Your own ad photo, shown in the same place when no launch is switched on. Only the first one switched on shows."}
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <Card>
          <p className="text-neutral-600">{launch ? "No launch added. Add one when a new model is coming." : "No ad photo yet. Add one to show on normal days."}</p>
        </Card>
      )}
      {data && data.length > 0 && (
        <ul className="space-y-3">
          {data.map((b, i) => {
            const status = STATUS[bannerStatus(b, now)];
            return (
              <li key={b.id}>
                <Card className="flex flex-wrap items-center gap-4">
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                    {b.imageKey && <img src={`/media/${b.imageKey}`} alt="" className="h-full w-full object-contain" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link to={`${base}/${b.id}`} className="font-semibold text-neutral-900 hover:underline">
                        {b.headline}
                      </Link>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {b.videoKey && <Badge>Video</Badge>}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-neutral-500">
                      {[b.productName, schedule(b)].filter(Boolean).join(" · ") || "No dates set"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${b.headline} up`}>
                      Up
                    </Button>
                    <Button variant="secondary" disabled={busy || i === data.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${b.headline} down`}>
                      Down
                    </Button>
                    <Button
                      variant={b.isActive ? "secondary" : "primary"}
                      disabled={busy}
                      onClick={() => void run(() => api(`/banners/${b.id}`, { method: "PUT", body: { ...bannerFields(b), isActive: !b.isActive } }))}
                    >
                      {b.isActive ? "Switch off" : "Switch on"}
                    </Button>
                    <Link to={`${base}/${b.id}`} className="rounded-full px-3 py-2 text-sm font-medium text-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)]">
                      Edit
                    </Link>
                    {confirming === b.id ? (
                      <>
                        <Button variant="danger" loading={busy} onClick={() => void run(() => api(`/banners/${b.id}`, { method: "DELETE" }))}>
                          Yes, delete
                        </Button>
                        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" disabled={busy} onClick={() => setConfirming(b.id)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function BannersPage() {
  return (
    <div>
      <PageHeader
        title="Banners"
        subtitle="What the home page shows: the top banner, and under the showroom photo either a new launch to pre-book or your ad photo."
        actions={
          <>
            <HeaderLink to="/top-banner/new?kind=post">Add top banner picture</HeaderLink>
            <HeaderLink to="/top-banner/new?kind=product">Add product to top banner</HeaderLink>
            <HeaderLink to="/launches/new">Add new launch</HeaderLink>
            <HeaderLink to="/banners/new">Add ad photo</HeaderLink>
          </>
        }
      />
      <div className="space-y-10">
        <TopBannerSection />
        <BannerSection kind="launch" />
        <BannerSection kind="banner" />
      </div>
    </div>
  );
}
