import { useState } from "react";
import { Link, useParams } from "react-router";
import { telHref, whatsAppLink } from "../../shared/india";
import { formatIst } from "../../shared/ist";
import { formatRupees } from "../../shared/money";
import { NEXT_STATUS, STATUS_LABEL, type Order } from "../../shared/orders";
import { Alert, Badge, Button, Card, PageHeader, Spinner, TextField } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useFetch } from "../lib/useFetch";
import { STATUS_TONE } from "./OrdersPage";

const ACTION: Record<"confirmed" | "ready" | "completed", string> = {
  confirmed: "Confirm order",
  ready: "Mark ready for pickup",
  completed: "Mark completed",
};

export function OrderDetailPage() {
  const { id } = useParams();
  const { data: order, error, loading, reload } = useFetch<Order>(`/orders/${id}`);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  async function move(o: Order, status: "confirmed" | "ready" | "completed" | "cancelled") {
    setBusy(true);
    setMessage(null);
    try {
      await api<Order>(`/orders/${o.id}/status`, { method: "PUT", body: { status, reason: status === "cancelled" ? reason : "", updatedAt: o.updatedAt } });
      setCancelling(false);
      setReason("");
      reload();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      if (err instanceof ApiError && (err.code === "CONFLICT" || err.code === "BAD_TRANSITION")) reload();
    } finally {
      setBusy(false);
    }
  }

  if (error && !order) return <Alert tone="error">{error}</Alert>;
  if (!order) return loading ? <Spinner /> : null;

  const next = NEXT_STATUS[order.status];
  const forward = next.filter((s): s is "confirmed" | "ready" | "completed" => s !== "cancelled");
  const canCancel = next.includes("cancelled");
  const call = telHref(order.customerPhone);
  const chat = whatsAppLink(order.customerPhone, `Hi ${order.customerName}, this is about your order #${order.number}.`);

  return (
    <div>
      <p className="mb-2 text-sm">
        <Link to="/orders" className="text-[var(--ui-blue)] hover:underline">
          ‹ All orders
        </Link>
      </p>
      <PageHeader
        title={`Order #${order.number}`}
        subtitle={
          <>
            Placed {formatIst(order.createdAt)} · <Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>
          </>
        }
      />
      {message && <Alert tone="error">{message}</Alert>}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <h2 className="mb-3 text-base font-semibold">Items</h2>
          <ul className="divide-y divide-neutral-100 text-sm tabular-nums">
            {order.items.map((i) => (
              <li key={`${i.variantId}-${i.colourName}`} className="flex justify-between gap-4 py-2.5">
                <span>
                  <Link to={`/products/${i.productId}`} className="font-medium text-neutral-900 hover:underline">
                    {i.productName}
                  </Link>
                  <span className="block text-neutral-600">{[i.variantLabel, i.colourName].filter(Boolean).join(", ")}</span>
                  <span className="block text-neutral-500">
                    {i.qty} × {formatRupees(i.unitPricePaise)}
                  </span>
                </span>
                <span className="font-medium">{formatRupees(i.unitPricePaise * i.qty)}</span>
              </li>
            ))}
            <li className="flex justify-between py-2.5 font-semibold">
              <span>Total</span>
              <span>{formatRupees(order.totalPaise)}</span>
            </li>
          </ul>
          <p className="mt-2 text-xs text-neutral-500">Prices are what the customer saw when ordering. Stock is not reduced automatically; update it on the Stock page once the sale is done.</p>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <h2 className="mb-3 text-base font-semibold">Customer</h2>
            <p className="font-medium">{order.customerName}</p>
            <p className="text-sm tabular-nums text-neutral-600">{order.customerPhone}</p>
            <p className="mt-3 flex flex-wrap gap-3 text-sm">
              {call && (
                <a className="text-[var(--ui-blue)] hover:underline" href={call}>
                  Call
                </a>
              )}
              {chat && (
                <a className="text-[var(--ui-blue)] hover:underline" href={chat} target="_blank" rel="noopener">
                  Message on WhatsApp
                </a>
              )}
            </p>
            <p className="mt-3 text-sm text-neutral-700">
              <span className="font-medium">{order.fulfilment === "delivery" ? "Wants delivery" : "Will pick up"}</span>
              {order.fulfilment === "delivery" && " (confirm the area and any charge)"}
            </p>
            {order.note && <p className="mt-3 whitespace-pre-line text-sm text-neutral-700">“{order.note}”</p>}
          </Card>

          {order.status === "cancelled" && (
            <Card>
              <h2 className="mb-1 text-base font-semibold">Cancelled</h2>
              <p className="text-sm text-neutral-600">{order.cancelReason}</p>
            </Card>
          )}

          {(forward.length > 0 || canCancel) && (
            <Card>
              <h2 className="mb-3 text-base font-semibold">Next step</h2>
              <div className="grid gap-2">
                {forward.map((s) => (
                  <Button key={s} type="button" loading={busy} onClick={() => void move(order, s)}>
                    {ACTION[s]}
                  </Button>
                ))}
                {canCancel && !cancelling && (
                  <Button variant="secondary" type="button" onClick={() => setCancelling(true)}>
                    Cancel order
                  </Button>
                )}
              </div>
              {cancelling && (
                <form
                  className="mt-3 grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void move(order, "cancelled");
                  }}
                >
                  <TextField label="Why is it cancelled?" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} hint="Kept with the order. Orders are never deleted." />
                  <div className="flex gap-2">
                    <Button type="submit" variant="secondary" loading={busy} disabled={reason.trim() === ""}>
                      Cancel this order
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setCancelling(false)}>
                      Keep it
                    </Button>
                  </div>
                </form>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
