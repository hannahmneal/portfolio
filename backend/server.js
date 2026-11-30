// =============================================================================
// backend/server.js — Express API server
//
// Routes, validation, SQL and response shaping live in routes.js, controllers/,
// models/ and responses.js. This file is the server: transport, security
// headers, limits, the auth gate and the error handlers.
//
// All routes live under /portfolio, e.g.
//   https://api.redqueen.run/portfolio/projects
// (no /api prefix — the `api.` subdomain already says it)
//
// =============================================================================

import express from "express"
import helmet from "helmet"
import rateLimit, { ipKeyGenerator } from "express-rate-limit"
import { requireApiKey } from "./middleware/auth.js"
import { createApiRouter } from "./routes.js"

const app = express()
const PORT = process.env.PORT ?? 3001

// Render terminates TLS at its own proxy and Cloudflare sits in front of
// that, so req.ip would otherwise be an internal hop. Trusting the chain
// makes req.ip the real client, so the rate limiter buckets by actual caller
// instead of by Render's load balancer.
app.set("trust proxy", true)
app.disable("x-powered-by")

// Security response headers.
app.use(helmet({
    contentSecurityPolicy: { directives: { "default-src": ["'none'"], "frame-ancestors": ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-origin" },
    referrerPolicy: { policy: "no-referrer" },
}))

// Cap body size: these endpoints take small JSON objects, and an unbounded
// parser can tie up a free-tier instance.
app.use(express.json({ limit: "16kb" }))

// NOTE: there is deliberately no CORS middleware. If an endpoint ever has to be browser-reachable directly, add CORS to that route alone.

// Cloudflare's IP, not the visitor's, is what Render sees as the socket peer;
// with `trust proxy` the visitor is req.ip. Normalise it so IPv6 callers are
// bucketed by subnet rather than by a single rotating address.
const clientKey = (req) => ipKeyGenerator(req.ip ?? "unknown", 56)

const limiter = (windowMs, limit, extra = {}) => rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: clientKey,
    message: { error: "Too many requests" },
    ...extra,
})

// Broad limiter: a backstop against a key holder (or leaked key) hammering the database.
app.use(limiter(60_000, Number(process.env.RATE_LIMIT_MAX ?? 120)))

// Tighter limiter on unauthenticated attempts: makes guessing a 32-byte key
// pointless rather than merely slow.
//
// This uses `requestWasSuccessful`, which counts every response >= 400. Only
// 401 and 403 are credential failures; a 400 means the key was accepted and
// the body was wrong, and a 404 or 500 means it was accepted and something
// else happened.
//
// Both options are required together: `requestWasSuccessful` redefines
// what "successful" means, and `skipSuccessfulRequests` acts on it.
const authAttemptLimiter = limiter(15 * 60_000, 20, {
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
})

// ---------------------------------------------------------------------------
app.get("/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() })
})

// ---------------------------------------------------------------------------
// Everything below this line requires a whitelisted API key, and every write
// requires a write-scoped one. Mounted as a gate on the whole app rather than
// per-route, so a route added later is private by default instead of
// accidentally public.
// ---------------------------------------------------------------------------
app.use(authAttemptLimiter, requireApiKey())

// Same reasoning as the broad limiter above: five per hour is the production
// value, and the suite was already four requests into that budget.
const contactLimiter = limiter(60 * 60_000, Number(process.env.CONTACT_RATE_LIMIT_MAX ?? 5))

app.use("/portfolio", createApiRouter({ contactLimiter }))

// Unknown paths. Unauthenticated callers never reach this. A key 
// holder (including the Pages Function proxy) gets a 404, which 
// keeps a typo in the proxy's allowlist from looking like a revoked key.
app.use((_req, res) => {
    res.status(404).json({ error: "Not found" })
})

// Body-parser failures would otherwise fall through to Express' default
// handler, which answers with an HTML page containing a stack trace.
app.use((err, _req, res, _next) => {
    if (err?.type === "entity.too.large") {
        return res.status(413).json({ error: "Request body too large" })
    }
    if (err instanceof SyntaxError) {
        return res.status(400).json({ error: "Invalid JSON body" })
    }
    console.error("Unhandled error:", err)
    res.status(500).json({ error: "Internal server error" })
})

// Export app for testing; only listen when run directly
if (process.env.NODE_ENV !== 'test') {
    app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`))
}

export default app
