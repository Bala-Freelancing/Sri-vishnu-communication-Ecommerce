import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Dashboard, Tally } from "../../shared/home";
import { formatRupees } from "../../shared/money";
import type { ShopSettings } from "../../shared/settings";
import { LOW_STOCK } from "../../shared/stock";
import { useAuth } from "../auth/useAuth";
import { formatDay, OrdersChart } from "../components/OrdersChart";
import { Alert, Badge, Card, PageHeader, Spinner } from "../components/ui";
import { useFetch } from "../lib/useFetch";

interface SetupStep {
  label: string;
  why: string;
  done: boolean;
}

/** What the store needs before customers can use it, from the shop details. */
export function setupSteps(s: ShopSettings): SetupStep[] {
  return [
    { label: "WhatsApp number", why: "Orders, enquiries and pre-bookings are sent here.", done: s.whatsappNumber !== "" },
    { label: "Shop address and pincode", why: "Shown on every page and to Google.", done: s.addressLine !== "" && s.pincode !== "" },
    { label: "Opening hours", why: "Tells customers when to visit.", done: s.openingHours !== "" },
    { label: "Phone number", why: "For customers who prefer to call.", done: s.phone !== "" },
    { label: "Google Maps link or map position", why: "Powers the Get directions button.", done: s.mapUrl !== "" || (s.latitude !== null && s.longitude !== null) },
  ];
}

function Check({ done }: { done: boolean }) {
  return done ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-green-600" fill="none" stroke="currentColor" strokeWidth="2.2" aria-label="Done">
      <path d="M5 12l5 5 9-10" />
    </svg>
  ) : (
    <span className="h-5 w-5 shrink-0 rounded-full border-2 border-[var(--ui-field-border)]" aria-label="Not done" />
  );
}

function Tile({ label, tally }: { label: string; tally: Tally }) {
  return (
    <Card>
      <p className="text-sm text-[var(--ui-ink-3)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{formatRupees(tally.valuePaise)}</p>
      <p className="mt-0.5 text-sm text-[var(--ui-ink-2)]">{tally.orders === 1 ? "1 order" : `${tally.orders} orders`}</p>
    </Card>
  );
}

function Fact({ label, value, to, warn }: { label: string; value: ReactNode; to?: string; warn?: boolean }) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-2.5">
      <span className="text-sm text-[var(--ui-ink-2)]">{label}</span>
      <span className="flex items-baseline gap-2 text-right text-sm font-medium">
        {warn && <Badge tone="amber">Check</Badge>}
        {to ? (
          <Link to={to} className="text-[var(--ui-blue)] hover:underline">
            {value}
          </Link>
        ) : (
          value
        )}
      </span>
    </li>
  );
}

function Health({ h }: { h: Dashboard["health"] }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <h2 className="text-lg font-semibold">On the home page now</h2>
        <ul className="mt-2 divide-y divide-[var(--ui-panel-border)]">
          <Fact label="Moving banner" to="/banners" value={h.banner.picked ? h.banner.names.join(", ") : `Automatic: ${h.banner.names.length} newest products`} />
          <Fact label="New arrivals" to="/new-arrivals" value={h.newArrivals.picked ? `Your ${h.newArrivals.count} picks` : "Automatic: newest products"} />
          <Fact label="Under the showroom photo" to="/banners" value={h.promo ? `${h.promo.kind === "launch" ? "New launch" : "Ad photo"}: ${h.promo.headline}` : "Nothing switched on"} />
        </ul>
      </Card>
      <Card>
        <h2 className="text-lg font-semibold">Catalogue</h2>
        <ul className="mt-2 divide-y divide-[var(--ui-panel-border)]">
          <Fact label="Published products" to="/products" value={h.published} />
          <Fact label="Drafts (not on the store)" to="/products" value={h.drafts} />
          <Fact label="Published without a photo" to="/products" value={h.noPhoto} warn={h.noPhoto > 0} />
          <Fact label="Published without a price" to="/products" value={h.noPrice} warn={h.noPrice > 0} />
          <Fact label="Versions out of stock" to="/stock" value={h.outOfStock} warn={h.outOfStock > 0} />
          <Fact label={`Versions running low (${LOW_STOCK} or fewer)`} to="/stock" value={h.lowStock} warn={h.lowStock > 0} />
        </ul>
      </Card>
    </div>
  );
}

export function HomePage() {
  const { state } = useAuth();
  const name = state.status === "authenticated" ? state.user.displayName : "";
  const { data, error, loading } = useFetch<ShopSettings>("/settings/shop");
  const dash = useFetch<Dashboard>("/dashboard");
  const steps = data ? setupSteps(data) : [];
  const remaining = steps.filter((s) => !s.done).length;
  const d = dash.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${name}`}
        subtitle="How the shop is doing, and what the store shows."
        actions={
          <a href="/" target="_blank" rel="noopener" className="rounded-full px-3 py-2 text-sm font-medium text-[var(--ui-blue)] hover:bg-[var(--ui-row-hover)]">
            Open the store ›
          </a>
        }
      />
      {error && <Alert tone="error">{error}</Alert>}
      {dash.error && <Alert tone="error">{dash.error}</Alert>}
      {(loading || dash.loading) && !d && <Spinner />}

      {data && remaining > 0 && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">Finish setting up your store</h2>
            <Link to="/settings" className="text-sm font-medium text-[var(--ui-blue)] hover:underline">
              Edit shop details ›
            </Link>
          </div>
          <p className="mt-1 text-sm text-[var(--ui-ink-3)]">{remaining} of {steps.length} still to fill in.</p>
          <ul className="mt-4 divide-y divide-[var(--ui-panel-border)]">
            {steps.map((step) => (
              <li key={step.label} className="flex items-start gap-3 py-3">
                <Check done={step.done} />
                <div>
                  <p className="text-sm font-medium">{step.label}</p>
                  <p className="text-sm text-[var(--ui-ink-3)]">{step.why}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {d && (
        <>
          <section aria-labelledby="sales-title" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="sales-title" className="text-lg font-semibold">
                Orders
              </h2>
              <p className="text-sm text-[var(--ui-ink-3)]">Order value placed on the store, not counting cancelled orders. India time.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Tile label="Today" tally={d.sales.today} />
              <Tile label="Last 7 days" tally={d.sales.week} />
              <Tile label="Last 30 days" tally={d.sales.month} />
            </div>
          </section>

          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Order value per day, last 30 days</h2>
              <Link to="/orders" className="text-sm font-medium text-[var(--ui-blue)] hover:underline">
                All orders ›
              </Link>
            </div>
            <div className="mt-4">
              <OrdersChart days={d.daily} />
            </div>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-[var(--ui-blue)]">Show as a table</summary>
              <table className="mt-2 w-full text-left tabular-nums">
                <thead>
                  <tr className="text-[var(--ui-ink-3)]">
                    <th className="py-1 font-medium">Day</th>
                    <th className="py-1 text-right font-medium">Orders</th>
                    <th className="py-1 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.daily].reverse().map((x) => (
                    <tr key={x.day} className="border-t border-[var(--ui-panel-border)]">
                      <td className="py-1">{formatDay(x.day)}</td>
                      <td className="py-1 text-right">{x.orders}</td>
                      <td className="py-1 text-right">{formatRupees(x.valuePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold">Top products, last 30 days</h2>
            {d.topProducts.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--ui-ink-3)]">No orders in the last 30 days yet.</p>
            ) : (
              <table className="mt-3 w-full text-left text-sm tabular-nums">
                <thead>
                  <tr className="text-[var(--ui-ink-3)]">
                    <th className="py-2 font-medium">Product</th>
                    <th className="py-2 text-right font-medium">Units</th>
                    <th className="py-2 text-right font-medium">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {d.topProducts.map((p) => (
                    <tr key={p.productId} className="border-t border-[var(--ui-panel-border)]">
                      <td className="py-2">
                        <Link to={`/products/${p.productId}`} className="hover:underline">
                          {p.name}
                        </Link>
                      </td>
                      <td className="py-2 text-right">{p.qty}</td>
                      <td className="py-2 text-right">{formatRupees(p.valuePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Health h={d.health} />
        </>
      )}
    </div>
  );
}
