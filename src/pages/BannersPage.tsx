import { useState } from "react";
import { Link } from "react-router";
import { bannerStatus, type Banner, type BannerKind, type BannerStatus } from "../../shared/banners";
import { SPOTLIGHT_FALLBACK, SPOTLIGHT_MAX } from "../../shared/catalogue";
import { spotlightStatus, type HomePick, type ProductOption, type SpotlightStatus } from "../../shared/home";
import { formatIst, fromIstInput } from "../../shared/ist";
import { AddProduct, PickRow } from "../components/home";
import { Alert, Badge, Button, Card, HeaderLink, PageHeader, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

const STATUS: Record<BannerStatus, { label: string; tone: "green" | "blue" | "amber" | "slate" }> = {
  live: { label: "Live", tone: "green" },
  scheduled: { label: "Scheduled", tone: "blue" },
  expired: { label: "Ended", tone: "amber" },
  hidden: { label: "Hidden", tone: "slate" },
};

function schedule(b: Banner): string {
  const parts: string[] = [];
  if (b.launchAt) parts.push(`Launch ${formatIst(b.launchAt)}`);
  if (b.showFrom) parts.push(`Shows from ${formatIst(b.showFrom)}`);
  if (b.showUntil) parts.push(`Hides ${formatIst(b.showUntil)}`);
  return parts.join(" · ");
}

const SPOT_STATUS: Record<SpotlightStatus, { label: string; tone: "green" | "blue" | "amber" | "slate" }> = {
  live: { label: "Showing", tone: "green" },
  scheduled: { label: "Scheduled", tone: "blue" },
  ended: { label: "Ended", tone: "amber" },
  draft: { label: "Draft, not shown", tone: "slate" },
};

/** The moving banner at the top of the home page: products picked here, each for a time window. */
function MovingBannerSection() {
  const { data, error, loading, reload } = useFetch<HomePick[]>("/home/spotlight");
  const options = useFetch<ProductOption[]>("/home/product-options");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  async function put(pick: Pick<HomePick, "id" | "updatedAt">, spotlightFrom: number | null, spotlightUntil: number | null) {
    setMessage(null);
    setBusy(true);
    try {
      await api(`/home/spotlight/${pick.id}`, { method: "PUT", body: { spotlightFrom, spotlightUntil, updatedAt: pick.updatedAt } });
      setFrom("");
      setUntil("");
      reload();
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fields);
        setMessage(err.message);
        if (err.code === "CONFLICT") reload();
      } else setMessage("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  // A product only needs its updatedAt, which the options list doesn't carry: read it first.
  async function add(id: number) {
    setFieldErrors({});
    const start = fromIstInput(from);
    const end = fromIstInput(until);
    if (Number.isNaN(start) || Number.isNaN(end)) return setFieldErrors({ from: ["Choose a valid date and time"] });
    try {
      const product = await api<{ id: number; updatedAt: number }>(`/products/${id}`);
      await put(product, start ?? Date.now(), end);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    }
  }

  const live = (data ?? []).filter((p) => spotlightStatus(p, now) === "live").length;
  return (
    <div>
      <div className="mb-3">
        <h2 className="text-lg font-semibold text-[var(--ui-ink)]">Moving banner</h2>
        <p className="mt-0.5 text-sm text-[var(--ui-ink-3)]">
          The big product card at the top of the home page. Up to {SPOTLIGHT_MAX} products take turns, earliest start first.
          {live === 0 && ` Nothing is showing now, so the ${SPOTLIGHT_FALLBACK} newest products with a photo fill it.`}
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length > 0 && (
        <ul className="mb-3 space-y-3">
          {data.map((p) => {
            const status = SPOT_STATUS[spotlightStatus(p, now)];
            const when = [p.spotlightFrom !== null && `From ${formatIst(p.spotlightFrom)}`, p.spotlightUntil !== null ? `until ${formatIst(p.spotlightUntil)}` : "until you remove it"].filter(Boolean).join(" ");
            return (
              <li key={p.id}>
                <PickRow
                  pick={p}
                  badges={
                    <>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      <span className="text-sm text-neutral-500">{when}</span>
                    </>
                  }
                  actions={
                    <Button variant="secondary" disabled={busy} onClick={() => void put(p, null, null)}>
                      Remove
                    </Button>
                  }
                />
              </li>
            );
          })}
        </ul>
      )}
      <AddProduct label="Add a product to the banner" options={options.data} exclude={(data ?? []).map((p) => p.id)} busy={busy} onAdd={(id) => void add(id)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Show from (India time)" type="datetime-local" hint="Leave empty to start now." value={from} errors={fieldErrors.from ?? fieldErrors.spotlightFrom} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="Until (India time)" type="datetime-local" hint="Leave empty to keep it until you remove it." value={until} errors={fieldErrors.spotlightUntil} onChange={(e) => setUntil(e.target.value)} />
        </div>
      </AddProduct>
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
        subtitle="What the home page shows: the moving product banner at the top, and under the showroom photo either a new launch to pre-book or your ad photo."
        actions={
          <>
            <HeaderLink to="/launches/new">Add new launch</HeaderLink>
            <HeaderLink to="/banners/new">Add ad photo</HeaderLink>
          </>
        }
      />
      <div className="space-y-10">
        <MovingBannerSection />
        <BannerSection kind="launch" />
        <BannerSection kind="banner" />
      </div>
    </div>
  );
}
