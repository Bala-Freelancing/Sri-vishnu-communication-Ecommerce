// The admin side menu. "Home promo" is the banners section: the slot under the collections on the home page.

export interface NavItem {
  label: string;
  to: string;
  /** SVG path data for the item's icon (24×24, stroke). */
  icon: string;
}

export const NAV: NavItem[] = [
  { label: "Dashboard", to: "/", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { label: "Orders", to: "/orders", icon: "M6 3h12l2 4v14H4V7zM4 7h16M9 11a3 3 0 0 0 6 0" },
  { label: "Pre-bookings", to: "/bookings", icon: "M7 3v3M17 3v3M4 8h16M5 5h14v16H5zM9 14l2 2 4-4" },
  { label: "Products", to: "/products", icon: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8" },
  { label: "Stock", to: "/stock", icon: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10" },
  { label: "Home promo", to: "/banners", icon: "M3 6h18v12H3zM3 15l5-4 4 3 3-2 6 4" },
  { label: "Shop details", to: "/settings", icon: "M4 21V9l8-6 8 6v12M9 21v-6h6v6" },
];
