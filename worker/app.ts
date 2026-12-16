import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from "../shared/banners";
import { adminRoutes } from "./admin";
import { AppError, handleError } from "./lib/errors";
import { requestContext, sameOriginOnly } from "./middleware";
import { authRoutes } from "./routes/auth";
import { bannerRoutes } from "./routes/banners";
import { heroRoutes } from "./routes/hero";
import { offerRoutes } from "./routes/offers";
import { bookingRoutes } from "./routes/bookings";
import { dashboardRoutes } from "./routes/dashboard";
import { homeRoutes } from "./routes/home";
import { orderRoutes } from "./routes/orders";
import { mediaApiRoutes, serveMedia } from "./routes/media";
import { productRoutes } from "./routes/products";
import { settingsRoutes } from "./routes/settings";
import { stockRoutes } from "./routes/stock";
import { storeNotFound, storeRoutes, storeServerError } from "./store/routes";
import type { AppEnv } from "./types";

export const app = new Hono<AppEnv>();

// ---- JSON API (/api/*) ----
app.use("/api/*", requestContext);
app.use(
  "/api/*",
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    strictTransportSecurity: "max-age=31536000; includeSubDomains",
  }),
);
const tooLarge = () => {
  throw new AppError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
};
const jsonLimit = bodyLimit({ maxSize: 64 * 1024, onError: tooLarge });
const imageLimit = bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: tooLarge });
const videoLimit = bodyLimit({ maxSize: MAX_VIDEO_BYTES, onError: tooLarge });
// Only the picture and video uploads may be large; every other API body is small JSON.
app.use("/api/*", (c, next) => (c.req.path === "/api/media" ? imageLimit(c, next) : c.req.path === "/api/media/video" ? videoLimit(c, next) : jsonLimit(c, next)));
app.use("/api/*", sameOriginOnly);

app.get("/api/health", async (c) => {
  await c.env.DB.prepare("SELECT 1").first();
  return c.json({ status: "ok" });
});

app.route("/api/auth", authRoutes);
app.route("/api/settings", settingsRoutes);
app.route("/api/banners", bannerRoutes);
app.route("/api/hero", heroRoutes);
app.route("/api/offers", offerRoutes);
app.route("/api/products", productRoutes);
app.route("/api/stock", stockRoutes);
app.route("/api/orders", orderRoutes);
app.route("/api/bookings", bookingRoutes);
app.route("/api/home", homeRoutes);
app.route("/api/dashboard", dashboardRoutes);
app.route("/api/media", mediaApiRoutes);

// Uploaded pictures, served from R2 on the shop's own address (the store CSP only allows 'self').
app.get("/media/:name", serveMedia);

// ---- Admin app (/admin/*) and public store pages ----
app.route("/", adminRoutes);
app.route("/", storeRoutes);

const isApi = (path: string) => path === "/api" || path.startsWith("/api/");

app.notFound((c) => {
  if (isApi(c.req.path)) throw new AppError(404, "NOT_FOUND", `No API route for ${c.req.method} ${c.req.path}`);
  return storeNotFound(c);
});

app.onError((err, c) => {
  if (isApi(c.req.path)) return handleError(err, c);
  // A refused store form (wrong origin, too large) is the visitor's problem, not a server error.
  if (err instanceof AppError && err.status < 500) {
    c.header("Cache-Control", "no-store");
    return c.text(err.message, err.status);
  }
  console.error(JSON.stringify({ level: "error", method: c.req.method, path: c.req.path, error: err.message, stack: err.stack }));
  return storeServerError(c);
});
