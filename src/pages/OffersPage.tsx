import { useState } from "react";
import { Link } from "react-router";
import { bannerStatus, type BannerStatus } from "../../shared/banners";
import { formatIst } from "../../shared/ist";
import { liveOffersOf, OFFER_LIVE_MAX, type DailyOffer } from "../../shared/offers";
import { Alert, Badge, Button, Card, HeaderLink, PageHeader, Spinner } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";

const STATUS: Record<BannerStatus, { label: string; tone: "green" | "blue" | "amber" | "slate" }> = {
  live: { label: "In its dates", tone: "green" },
  scheduled: { label: "Coming", tone: "blue" },
  expired: { label: "Ended", tone: "amber" },
  hidden: { label: "Switched off", tone: "slate" },
};

/** The fields an offer is saved with, from the offer itself: used to switch it on or off. */
export const offerFields = (o: DailyOffer) => ({
  headline: o.headline,
  subtext: o.subtext,
  code: o.code,
  imageKey: o.imageKey,
  imageAlt: o.imageAlt,
  buttonKind: o.buttonKind,
  buttonLabel: o.buttonLabel,
  link: o.link,
  isActive: o.isActive,
  sortOrder: o.sortOrder,
  showFrom: o.showFrom,
  showUntil: o.showUntil,
  updatedAt: o.updatedAt,
});

const dates = (o: DailyOffer) => [o.showFrom !== null ? `From ${formatIst(o.showFrom)}` : "From now", o.showUntil !== null ? `until ${formatIst(o.showUntil)}` : "until you switch it off"].join(" ");

export function OffersPage() {
  const { data, error, loading, reload } = useFetch<DailyOffer[]>("/offers");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [now] = useState(() => Date.now());
  const showing = data ? liveOffersOf(data, now) : [];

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

  return (
    <div>
      <PageHeader
        title="Daily offers"
        subtitle={`A card that pops up when a customer opens the shop, once per visit, on whichever page they land. Plan offers ahead with dates. Up to ${OFFER_LIVE_MAX} live offers share the card as slides that move on by themselves, in the position you give each offer.`}
        actions={<HeaderLink to="/offers/new">Add offer</HeaderLink>}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {message && <Alert tone="error">{message}</Alert>}
      {loading && !data && <Spinner />}
      {data && (
        <Card className="mb-4">
          <p className="text-neutral-700">
            {showing.length ? (
              <>
                Showing now{showing.length > 1 ? `, as ${showing.length} slides` : ""}:{" "}
                {showing.map((o, i) => (
                  <span key={o.id}>
                    {i > 0 && ", "}
                    <strong>{showing.length > 1 ? `${i + 1}. ${o.headline}` : o.headline}</strong>
                  </span>
                ))}
              </>
            ) : (
              "No offer is showing now, so no pop-up appears."
            )}
          </p>
        </Card>
      )}
      {data && data.length === 0 && (
        <Card>
          <p className="text-neutral-600">No offers yet. Add today's offer to show it as a pop-up.</p>
        </Card>
      )}
      {data && data.length > 0 && (
        <ul className="space-y-3">
          {data.map((o) => {
            const status = STATUS[bannerStatus(o, now)];
            const slide = showing.findIndex((s) => s.id === o.id);
            return (
              <li key={o.id}>
                <Card className="flex flex-wrap items-center gap-4">
                  <div className="h-16 w-24 shrink-0 overflow-hidden rounded-md bg-neutral-100">
                    {o.imageKey && <img src={`/media/${o.imageKey}`} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link to={`/offers/${o.id}`} className="font-semibold text-neutral-900 hover:underline">
                        {o.headline}
                      </Link>
                      {slide >= 0 ? (
                        <Badge tone="green">{showing.length > 1 ? `Showing now · slide ${slide + 1}` : "Showing now"}</Badge>
                      ) : (
                        <Badge tone={status.tone === "green" ? "slate" : status.tone}>{status.label}</Badge>
                      )}
                      <Badge>Position {o.sortOrder}</Badge>
                      {o.code && <Badge>{o.code}</Badge>}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-neutral-500">{dates(o)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant={o.isActive ? "secondary" : "primary"} disabled={busy} onClick={() => void run(() => api(`/offers/${o.id}`, { method: "PUT", body: { ...offerFields(o), isActive: !o.isActive } }))}>
                      {o.isActive ? "Switch off" : "Switch on"}
                    </Button>
                    <Link to={`/offers/${o.id}`} className="rounded-full px-3 py-2 text-sm font-medium text-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)]">
                      Edit
                    </Link>
                    {confirming === o.id ? (
                      <>
                        <Button variant="danger" loading={busy} onClick={() => void run(() => api(`/offers/${o.id}`, { method: "DELETE" }))}>
                          Yes, delete
                        </Button>
                        <Button variant="secondary" disabled={busy} onClick={() => setConfirming(null)}>
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <Button variant="secondary" disabled={busy} onClick={() => setConfirming(o.id)}>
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
