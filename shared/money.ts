// Money helpers. Prices are integer paise everywhere; never floats.

/** 1999900 -> "₹19,999", 19950 -> "₹199.50". Indian digit grouping (12,34,567). */
export function formatRupees(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) throw new RangeError("paise must be a non-negative integer");
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const digits = String(rupees);
  const grouped = digits.length > 3 ? `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${digits.slice(-3)}` : digits;
  return `₹${grouped}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

/** Whole-number percent off (rounded down), 0 when there is no offer. Integer maths only. */
export function discountPercent(mrpPaise: number, pricePaise: number): number {
  if (mrpPaise <= 0 || pricePaise >= mrpPaise) return 0;
  return Math.floor(((mrpPaise - pricePaise) * 100) / mrpPaise);
}

/** "₹23,999" or "23999" typed in the admin -> paise, or null if not a valid amount (max 2 decimals). */
export function parseRupees(input: string): number | null {
  const m = input.trim().replace(/^₹\s*/, "").replace(/,/g, "").match(/^(\d{1,9})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0);
}

/** 2399900 -> "23999.00": plain decimal for search-engine data, integer maths only. */
export function rupeesDecimal(paise: number): string {
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}
