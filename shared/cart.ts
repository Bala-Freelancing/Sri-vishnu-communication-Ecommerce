// The shopping cart lives in the visitor's browser; the server only ever reads it as a list of choices
// (which version, which colour, how many) and looks up the prices itself.
import { z } from "zod";
import { MAX_LINES, MAX_QTY, type OrderInput } from "./orders";

export const cartLineSchema = z.object({
  v: z.number().int().positive(),
  c: z.number().int().positive().nullable(),
  q: z.number().int().min(1).max(MAX_QTY),
});
export type CartLine = z.infer<typeof cartLineSchema>;

const cartSchema = z.array(cartLineSchema).min(1).max(MAX_LINES);

/** Reads a cart sent as JSON text; null when it is missing, malformed or too big. */
export function parseCart(text: string | null | undefined): CartLine[] | null {
  if (!text || text.length > 2000) return null;
  try {
    const parsed = cartSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const cartToOrderLines = (cart: CartLine[]): OrderInput["lines"] => cart.map((l) => ({ variantId: l.v, colourId: l.c, qty: l.q }));

/** One cart line as the cart page shows it, priced by the server. */
export interface CartPreviewLine {
  variantId: number;
  colourId: number | null;
  qty: number;
  productName: string;
  productSlug: string;
  variantLabel: string;
  colourName: string;
  imageSrc: string;
  stock: number;
  /** How many may be asked for: the stock when the owner confirmed it, else the per-order cap. */
  limit: number;
  /** Prices as text, e.g. "₹12,999". */
  unitText: string;
  lineText: string;
  /** False when the item is no longer on sale or has less stock than the cart asks for. */
  ok: boolean;
  problem: string;
}

export interface CartPreview {
  lines: CartPreviewLine[];
  totalText: string;
}
