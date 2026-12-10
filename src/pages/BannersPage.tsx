import { useState } from "react";
import { Link } from "react-router";
import { bannerStatus, type Banner, type BannerKind, type BannerStatus } from "../../shared/banners";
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

function schedule(b: Banner): string {
  const parts: string[] = [];
  if (b.launchAt) parts.push(`Launch ${formatIst(b.launchAt)}`);
  if (b.showFrom) parts.push(`Shows from ${formatIst(b.showFrom)}`);
  if (b.showUntil) parts.push(`Hides ${formatIst(b.showUntil)}`);
  return parts.join(" · ");
}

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
        <h2 className="text-lg font-semibold text-[var(--ui-ink)]">{launch ? "New launch" : "Banners"}</h2>
        <p className="mt-0.5 text-sm text-[var(--ui-ink-3)]">
          {launch
            ? "New models about to launch. They show first on the home page with a Book now button. Hide one when its launch is over."
            : "Everyday product banners, shown below any launch in this order."}
        </p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && (
        <Card>
          <p className="text-neutral-600">{launch ? "No launch added. Add one when a new model is coming." : "No banners yet. Add one for a product."}</p>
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
        title="Home promo"
        subtitle="The space under “Explore the showroom” on the home page. It shows the first switched-on launch (with a Pre-book button), otherwise the first switched-on banner (your ad photo), otherwise nothing. Use Show from / Hide after to run it for a set time."
        actions={
          <>
            <HeaderLink to="/banners/new">Add banner</HeaderLink>
            <HeaderLink to="/launches/new">New launch</HeaderLink>
          </>
        }
      />
      <div className="space-y-10">
        <BannerSection kind="launch" />
        <BannerSection kind="banner" />
      </div>
    </div>
  );
}
