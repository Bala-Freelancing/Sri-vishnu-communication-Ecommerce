import { Hono, type Context } from "hono";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./types";

/**
 * /admin and every path under it return the admin app's index.html (built by
 * Vite into the asset store as "/"); React Router takes it from there. Served
 * by the Worker so the store can own "/" and the admin gets strict headers.
 */
export const adminRoutes = new Hono<AppEnv>();

// `vite dev` injects an inline React refresh script into index.html; allow it
// there only. Production builds have no inline scripts.
const isDev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true;

adminRoutes.use(
  "/admin/*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: isDev ? ["'self'", "'unsafe-inline'"] : ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:"],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
    strictTransportSecurity: "max-age=31536000; includeSubDomains",
    referrerPolicy: "same-origin",
  }),
);

const serveApp = async (c: Context<AppEnv>) => {
  const asset = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url), { method: "GET" }));
  if (!asset.ok) throw new Error(`admin index.html not found in assets (${asset.status})`);
  return c.body(await asset.text(), 200, {
    "Content-Type": "text/html; charset=utf-8",
    // Always revalidate, so a deploy reaches the owner on the next page load.
    "Cache-Control": "no-cache",
    "X-Robots-Tag": "noindex, nofollow",
  });
};

adminRoutes.get("/admin", serveApp);
adminRoutes.get("/admin/*", serveApp);
