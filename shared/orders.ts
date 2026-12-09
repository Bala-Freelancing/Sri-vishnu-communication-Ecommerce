// WhatsApp orders: types and validation shared by the store, the admin app and the Worker.
import { z } from "zod";
import { indianMobile } from "./india";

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
export const MAX_LINES = 20;

/** The number the customer and the owner both see. */
export const orderNumber = (id: number) => 1000 + id;

export const orderLineSchema = z.object({
  variantId: z.number().int().positive(),
  colourId: z.number().int().positive().nullable(),
  qty: z.number().int().min(1, "Choose at least 1").max(MAX_QTY, `You can order up to ${MAX_QTY} of one item here`),
});

export const orderInputSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Keep your name under 80 characters"),
  phone: z
    .string()
    .trim()
    .max(20, "Enter a 10-digit mobile number")
    .transform((v, ctx) => {
      const ten = indianMobile(v);
      if (!ten) ctx.addIssue({ code: "custom", message: "Enter a 10-digit mobile number, such as 98765 43210" });
      return ten ?? "";
    }),
  note: z.string().trim().max(300, "Keep the note under 300 characters"),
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
