// The admin side menu. Later modules add Products, Banners, Bookings, Stock.

export interface NavItem {
  label: string;
  to: string;
  /** SVG path data for the item's icon (24×24, stroke). */
  icon: string;
}

export const NAV: NavItem[] = [
  { label: "Dashboard", to: "/", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { label: "Banners", to: "/banners", icon: "M3 6h18v12H3zM3 15l5-4 4 3 3-2 6 4" },
  { label: "Shop details", to: "/settings", icon: "M4 21V9l8-6 8 6v12M9 21v-6h6v6" },
];
