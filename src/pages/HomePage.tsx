import { Link } from "react-router";
import type { ShopSettings } from "../../shared/settings";
import { useAuth } from "../auth/useAuth";
import { Alert, Card, PageHeader, Spinner } from "../components/ui";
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

export function HomePage() {
  const { state } = useAuth();
  const name = state.status === "authenticated" ? state.user.displayName : "";
  const { data, error, loading } = useFetch<ShopSettings>("/settings/shop");
  const steps = data ? setupSteps(data) : [];
  const remaining = steps.filter((s) => !s.done).length;

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${name}`} subtitle="Manage your online store." />
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}

      {data && (
        <Card>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{remaining === 0 ? "Your shop details are complete" : "Finish setting up your store"}</h2>
            <Link to="/settings" className="text-sm font-medium text-[var(--ui-blue)] hover:underline">
              Edit shop details ›
            </Link>
          </div>
          {remaining > 0 && <p className="mt-1 text-sm text-[var(--ui-ink-3)]">{remaining} of {steps.length} still to fill in.</p>}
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

      <Card>
        <h2 className="text-lg font-semibold">Your store</h2>
        <p className="mt-1 text-sm text-[var(--ui-ink-3)]">See the website exactly as customers do.</p>
        <a href="/" target="_blank" rel="noopener" className="mt-3 inline-block text-sm font-medium text-[var(--ui-blue)] hover:underline">
          Open the store ›
        </a>
      </Card>
    </div>
  );
}
