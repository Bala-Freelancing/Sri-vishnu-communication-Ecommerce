import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { adminRoutes } from "./admin";
import { AppError, handleError } from "./lib/errors";
import { requestContext, sameOriginOnly } from "./middleware";
import { authRoutes } from "./routes/auth";
import { settingsRoutes } from "./routes/settings";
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
app.use(
  "/api/*",
  bodyLimit({
    maxSize: 64 * 1024,
    onError: () => {
      throw new AppError(413, "PAYLOAD_TOO_LARGE", "The request is too large.");
    },
  }),
);
app.use("/api/*", sameOriginOnly);

app.get("/api/health", async (c) => {
  await c.env.DB.prepare("SELECT 1").first();
  return c.json({ status: "ok" });
});

app.route("/api/auth", authRoutes);
app.route("/api/settings", settingsRoutes);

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
  console.error(JSON.stringify({ level: "error", method: c.req.method, path: c.req.path, error: err.message, stack: err.stack }));
  return storeServerError(c);
});
