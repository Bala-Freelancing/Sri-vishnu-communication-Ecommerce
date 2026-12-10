// Axis helpers for the dashboard chart (kept apart from the component so tests can import them).

/** Short rupee amounts for the axis, the Indian way: ₹950, ₹12K, ₹1.2L, ₹1.5Cr. */
export function compactRupees(paise: number): string {
  const r = paise / 100;
  const short = (n: number) => (n >= 100 ? Math.round(n) : Number(n.toFixed(2))).toString();
  if (r >= 1e7) return `₹${short(r / 1e7)}Cr`;
  if (r >= 1e5) return `₹${short(r / 1e5)}L`;
  if (r >= 1e3) return `₹${short(r / 1e3)}K`;
  return `₹${Math.round(r)}`;
}

/** A round amount at or just above the value (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10ⁿ), so the top gridline reads cleanly. */
export function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(v));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * step >= v) ?? 10) * step;
}
