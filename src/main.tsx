import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AuthProvider } from "./auth/AuthContext";
import "./index.css";
import { AppLayout } from "./layouts/AppLayout";
import { AccountPage } from "./pages/AccountPage";
import { BannerFormPage } from "./pages/BannerFormPage";
import { BannersPage } from "./pages/BannersPage";
import { TopBannerFormPage } from "./pages/TopBannerFormPage";
import { OffersPage } from "./pages/OffersPage";
import { OfferFormPage } from "./pages/OfferFormPage";
import { OrderDetailPage } from "./pages/OrderDetailPage";
import { OrdersPage } from "./pages/OrdersPage";
import { BookingDetailPage } from "./pages/BookingDetailPage";
import { BookingsPage } from "./pages/BookingsPage";
import { NotFoundPage, RouteErrorPage } from "./pages/ErrorPages";
import { HomePage } from "./pages/HomePage";
import { LoginPage } from "./pages/LoginPage";
import { NewArrivalsPage } from "./pages/NewArrivalsPage";
import { ProductFormPage } from "./pages/ProductFormPage";
import { ProductsPage } from "./pages/ProductsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StockPage } from "./pages/StockPage";
import { GuestOnly, RequireAuth } from "./routes/guards";

// The admin app lives under /admin; the store owns every other path.
const ADMIN_BASE = "/admin";

const router = createBrowserRouter(
  [
    {
      errorElement: <RouteErrorPage />,
      children: [
        { element: <GuestOnly />, children: [{ path: "/login", element: <LoginPage /> }] },
        {
          element: <RequireAuth />,
          children: [
            {
              element: <AppLayout />,
              children: [
                { index: true, element: <HomePage /> },
                { path: "/products", element: <ProductsPage /> },
                { path: "/products/new", element: <ProductFormPage /> },
                { path: "/products/:id", element: <ProductFormPage /> },
                { path: "/orders", element: <OrdersPage /> },
                { path: "/orders/:id", element: <OrderDetailPage /> },
                { path: "/bookings", element: <BookingsPage /> },
                { path: "/bookings/:id", element: <BookingDetailPage /> },
                { path: "/stock", element: <StockPage /> },
                { path: "/banners", element: <BannersPage /> },
                { path: "/new-arrivals", element: <NewArrivalsPage /> },
                { path: "/banners/new", element: <BannerFormPage kind="banner" /> },
                { path: "/banners/:id", element: <BannerFormPage kind="banner" /> },
                { path: "/offers", element: <OffersPage /> },
                { path: "/offers/new", element: <OfferFormPage /> },
                { path: "/offers/:id", element: <OfferFormPage /> },
                { path: "/top-banner", element: <Navigate to="/banners" replace /> },
                { path: "/top-banner/new", element: <TopBannerFormPage /> },
                { path: "/top-banner/:id", element: <TopBannerFormPage /> },
                { path: "/launches", element: <Navigate to="/banners" replace /> },
                { path: "/launches/new", element: <BannerFormPage kind="launch" /> },
                { path: "/launches/:id", element: <BannerFormPage kind="launch" /> },
                { path: "/settings", element: <SettingsPage /> },
                { path: "/account", element: <AccountPage /> },
              ],
            },
          ],
        },
        { path: "*", element: <NotFoundPage /> },
      ],
    },
  ],
  { basename: ADMIN_BASE },
);

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element");

createRoot(container).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
