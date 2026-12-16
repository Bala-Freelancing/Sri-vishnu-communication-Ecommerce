// WhatsApp orders: types and validation shared by the store, the admin app and the Worker.
import { z } from "zod";
import { customerName, customerNote, customerPhone } from "./fields";

export const ORDER_STATUSES = ["new", "confirmed", "ready", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "New",
  confirmed: "Confirmed",
  ready: "Ready",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** The next steps the owner can take from each status. Completed and cancelled are final. */
export const NEXT_STATUS: Record<OrderStatus, readonly ("confirmed" | "ready" | "completed" | "cancelled")[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const MAX_QTY = 10;

/**
 * How many of one version can be asked for. A count the owner set or confirmed is a real limit;
 * a placeholder count is not, so only the general per-order cap applies (the shop confirms
 * availability when it calls). 0 means it cannot be ordered.
 */
export function orderLimit(stock: number, stockChecked: boolean): number {
  if (stock <= 0) return 0;
  return stockChecked ? Math.min(stock, MAX_QTY) : MAX_QTY;
}
export const MAX_LINES = 20;

/** The number the customer and the owner both see. */
export const orderNumber = (id: number) => 1000 + id;

export const orderLineSchema = z.object({
  variantId: z.number().int().positive(),
  colourId: z.number().int().positive().nullable(),
  qty: z.number().int().min(1, "Choose at least 1").max(MAX_QTY, `You can order up to ${MAX_QTY} of one item here`),
});

export const FULFILMENT_LABEL = { pickup: "Pick up from the showroom", delivery: "Delivery (the shop confirms the area and any charge)" } as const;
export type Fulfilment = keyof typeof FULFILMENT_LABEL;

export const orderInputSchema = z.object({
  name: customerName,
  phone: customerPhone,
  note: customerNote,
  fulfilment: z.enum(["pickup", "delivery"], "Choose pickup or delivery").default("pickup"),
  lines: z.array(orderLineSchema).min(1, "Choose something to order").max(MAX_LINES, `At most ${MAX_LINES} items in one order`),
});
export type OrderInput = z.infer<typeof orderInputSchema>;

export interface OrderItem {
  variantId: number;
  productId: number;
  productName: string;
  variantLabel: string;
  colourName: string;
  qty: number;
  unitPricePaise: number;
  mrpPaise: number;
}

export interface OrderSummary {
  id: number;
  number: number;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  totalPaise: number;
  /** Pickup or delivery, as the customer asked. */
  fulfilment: Fulfilment;
  /** First item, e.g. "Redmi Note 14 Pro 5G, 8 GB + 128 GB". */
  firstItem: string;
  itemCount: number;
  createdAt: number;
}

export interface Order extends OrderSummary {
  note: string;
  cancelReason: string;
  items: OrderItem[];
  updatedAt: number;
}

export const orderStatusSchema = z
  .object({
    status: z.enum(["confirmed", "ready", "completed", "cancelled"]),
    reason: z.string().trim().max(200, "Keep the reason under 200 characters"),
    updatedAt: z.number().int(),
  })
  .refine((v) => v.status !== "cancelled" || v.reason !== "", { path: ["reason"], message: "Say why the order is cancelled" });

export interface OrderList {
  orders: OrderSummary[];
  /** How many orders are in each status, whatever the filters. */
  counts: Record<OrderStatus, number>;
}
