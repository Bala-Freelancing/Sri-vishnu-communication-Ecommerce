import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BOOKING_LABEL, BOOKING_STATUSES, type BookingList, type BookingStatus } from "../../shared/bookings";
import { formatIst } from "../../shared/ist";
import { Alert, Badge, Card, PageHeader, Spinner, TextField } from "../components/ui";
import { useFetch } from "../lib/useFetch";

export const BOOKING_TONE: Record<BookingStatus, "blue" | "amber" | "green" | "slate" | "red"> = {
  new: "blue",
  contacted: "amber",
  completed: "slate",
  cancelled: "red",
};

export function BookingsPage() {
  const [status, setStatus] = useState<BookingStatus | "">("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  const { data, error, loading } = useFetch<BookingList>(`/bookings?${params.toString()}`);

  const tabs: { key: BookingStatus | ""; label: string }[] = [{ key: "", label: "All" }, ...BOOKING_STATUSES.map((s) => ({ key: s, label: BOOKING_LABEL[s] }))];
  const total = data ? BOOKING_STATUSES.reduce((n, s) => n + data.counts[s], 0) : 0;

  return (
    <div>
      <PageHeader title="Pre-bookings" subtitle="Customers who asked you to keep an upcoming launch for them. Call them when it arrives, then mark the booking done." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Booking status">
        {tabs.map((t) => {
          const count = data ? (t.key ? data.counts[t.key] : total) : null;
          const on = status === t.key;
          return (
            <button
              key={t.key || "all"}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setStatus(t.key)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${on ? "bg-neutral-900 text-white" : "bg-white text-neutral-700 ring-1 ring-inset ring-neutral-200 hover:bg-neutral-50"}`}
            >
              {t.label}
              {count !== null && <span className="ml-1.5 tabular-nums opacity-70">{count}</span>}
            </button>
          );
        })}
      </div>
      <Card className="mb-4 max-w-md">
        <TextField label="Search" type="search" value={typed} maxLength={60} placeholder="Name, phone or product" onChange={(e) => setTyped(e.target.value)} />
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.bookings.length === 0 && (
        <Card>
          <p className="text-neutral-600">{q || status ? "No pre-bookings match this." : "No pre-bookings yet. They appear here when a customer fills in the Pre-book form on the website."}</p>
        </Card>
      )}
      {data && data.bookings.length > 0 && (
        <div className="ui-panel overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-neutral-200 text-[13px] text-neutral-600">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Booking</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Customer</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Wants</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {data.bookings.map((b) => (
                <tr key={b.id} className="hover:bg-[var(--ui-row-hover)]">
                  <td className="px-4 py-2.5">
                    <Link to={`/bookings/${b.id}`} className="font-medium text-neutral-900 hover:underline">
                      {b.number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    {b.customerName}
                    <span className="block text-xs text-neutral-500">{b.customerPhone}</span>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-700">{b.item}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={BOOKING_TONE[b.status]}>{BOOKING_LABEL[b.status]}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-600">{formatIst(b.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.bookings.length >= 200 && <p className="mt-3 text-sm text-neutral-500">Showing the latest 200. Search to find older ones.</p>}
    </div>
  );
}
