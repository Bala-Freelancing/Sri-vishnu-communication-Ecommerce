import { useEffect, useState } from "react";
import { Link } from "react-router";
import { formatIst } from "../../shared/ist";
import { formatRupees } from "../../shared/money";
import { ORDER_STATUSES, STATUS_LABEL, type OrderList, type OrderStatus } from "../../shared/orders";
import { Alert, Badge, Card, PageHeader, Spinner, TextField } from "../components/ui";
import { useFetch } from "../lib/useFetch";

export const STATUS_TONE: Record<OrderStatus, "blue" | "amber" | "green" | "slate" | "red"> = {
  new: "blue",
  confirmed: "amber",
  ready: "green",
  completed: "slate",
  cancelled: "red",
};

export function OrdersPage() {
  const [status, setStatus] = useState<OrderStatus | "">("");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 250);
    return () => clearTimeout(t);
  }, [typed]);

  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (q) params.set("q", q);
  const { data, error, loading } = useFetch<OrderList>(`/orders?${params.toString()}`);

  const tabs: { key: OrderStatus | ""; label: string }[] = [{ key: "", label: "All" }, ...ORDER_STATUSES.map((s) => ({ key: s, label: STATUS_LABEL[s] }))];
  const total = data ? ORDER_STATUSES.reduce((n, s) => n + data.counts[s], 0) : 0;

  return (
    <div>
      <PageHeader title="Orders" subtitle="Orders customers placed on the website and sent to the shop on WhatsApp. Open one to confirm it, mark it ready, or cancel it." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Order status">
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
        <TextField label="Search" type="search" value={typed} maxLength={60} placeholder="Name, phone or order number" onChange={(e) => setTyped(e.target.value)} />
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.orders.length === 0 && (
        <Card>
          <p className="text-neutral-600">{q || status ? "No orders match this." : "No orders yet. They appear here when a customer taps Order on a product page."}</p>
        </Card>
      )}
      {data && data.orders.length > 0 && (
        <div className="ui-panel overflow-x-auto" aria-busy={loading}>
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-neutral-200 text-[13px] text-neutral-600">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Order</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Customer</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Items</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Total</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Placed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 tabular-nums">
              {data.orders.map((o) => (
                <tr key={o.id} className="hover:bg-[var(--ui-row-hover)]">
                  <td className="px-4 py-2.5">
                    <Link to={`/orders/${o.id}`} className="font-medium text-neutral-900 hover:underline">
                      #{o.number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    {o.customerName}
                    <span className="block text-xs text-neutral-500">{o.customerPhone}</span>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-600">
                    {o.firstItem}
                    {o.itemCount > 1 && <span className="text-neutral-500"> +{o.itemCount - 1} more</span>}
                    {o.fulfilment === "delivery" && (
                      <span className="ml-2">
                        <Badge tone="blue">Delivery</Badge>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">{formatRupees(o.totalPaise)}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-600">{formatIst(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.orders.length >= 200 && <p className="mt-3 text-sm text-neutral-500">Showing the latest 200. Search to find older orders.</p>}
    </div>
  );
}
