// Stock inventory: types and validation shared by the admin app and the Worker.
import { z } from "zod";

/** A version with this many left or fewer (but not zero) is "low". */
export const LOW_STOCK = 5;
/** Most rows one report returns; narrow the filters to see others. */
export const STOCK_ROW_LIMIT = 500;

export interface StockRow {
  variantId: number;
  productId: number;
  productName: string;
  categoryName: string;
  productStatus: "draft" | "published";
  label: string;
  pricePaise: number;
  stock: number;
  /** False while the count is the starter catalogue's placeholder; the store then says "Check showroom availability". */
  stockChecked: boolean;
  /** Version's last change: sent back with an edit so two tabs cannot overwrite each other. */
  updatedAt: number;
}

export interface StockSummary {
  versions: number;
  outOfStock: number;
  lowStock: number;
  /** Stock on hand at selling price, in paise. */
  valuePaise: number;
}

export interface StockReport {
  rows: StockRow[];
  summary: StockSummary;
  truncated: boolean;
}

export type StockLevel = "out" | "low" | "in";

export const stockUpdateSchema = z.object({
  stock: z.number().int("Enter a whole number").min(0, "Stock cannot be below 0").max(100_000, "That is too many"),
  updatedAt: z.number().int(),
});
