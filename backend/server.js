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
import rateLimit, { ipKeyGenerator, MemoryStore } from "express-rate-limit"
import { requireApiKey } from "./middleware/auth.js"
import { createApiRouter } from "./routes.js"
import { clientKey } from "./clientKey.js"
import { MAX_PDF_BYTES } from "./models/resume.js"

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
// parser can tie up a free-tier instance. This parser only touches requests
// that declare application/json, so the resume upload's raw PDF body passes
// straight through it to the parser mounted on that one route below.
app.use(express.json({ limit: "16kb" }))

// NOTE: there is deliberately no CORS middleware. If an endpoint ever has to be browser-reachable directly, add CORS to that route alone.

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
//
// THE ABANDONED-REQUEST HOLE: express-rate-limit counts a hit on the way in
// and gives it back afterwards, but with `skipSuccessfulRequests` alone it
// only listens for the response's "finish" event. A request whose connection
// dies before any response is written never finishes, so it keeps its hit for
// the whole window. That is every request that piles up while Render
// cold-starts this free-tier instance after a deploy, each one dropped by the
// Pages proxy's timeout: twenty of them and a visitor gets 429 on /profile and
// /site with a warm API and a valid key.
//
// `skipFailedRequests` is NOT the fix, however much its name suggests it: it
// shares this `requestWasSuccessful`, so it would refund the 401s and 403s
// that are the only thing this limiter is meant to count. Instead the store is
// held here and `refundAbandonedAttempt` below adds the one missing listener.
//
// Exported as a factory so the tests can build one with a small budget and
// prove the counting rules, rather than restating the options and testing
// their own copy.
export const createAuthAttemptLimiter = (limit = 20) => {
    const store = new MemoryStore()

    const middleware = limiter(15 * 60_000, limit, {
        store,
        skipSuccessfulRequests: true,
        requestWasSuccessful: (_req, res) => res.statusCode !== 401 && res.statusCode !== 403,
    })

    // Hand the hit back when the connection died before a response was
    // written. "close" always fires; `writableEnded` is what tells the two
    // endings apart, and it is true for any response that was actually sent,
    // including the limiter's own 429.
    const refundAbandonedAttempt = (req, res, next) => {
        res.once("close", () => {
            if (res.writableEnded) return
            Promise.resolve(store.decrement(clientKey(req))).catch((err) => {
                console.error("Failed to refund an abandoned auth attempt:", err)
            })
        })
        next()
    }

    return [refundAbandonedAttempt, middleware]
}

const authAttemptLimiter = createAuthAttemptLimiter()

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

// The resume download has a per-day ledger in the database which has the real
// cap. This limiter is the cheap one in front of it: it stops a burst at the edge
// of the process, so hitting the endpoint a thousand times a minute costs a
// counter in memory instead of a thousand UPSERTs on a free-tier database. It 
// is set above the daily cap on purpose — exceeding the day's allowance should
// produce the ledger's explanatory 429, not this one's "Too many requests".
const downloadLimiter = limiter(60 * 60_000, Number(process.env.RESUME_DOWNLOAD_BURST_MAX ?? 20))

// `type` is matched strictly: a request that does not declare application/pdf
// leaves req.body unparsed, and the controller answers 400 rather than storing
// whatever arrived.
const pdfBody = express.raw({ type: "application/pdf", limit: MAX_PDF_BYTES })

app.use("/portfolio", createApiRouter({ contactLimiter, downloadLimiter, pdfBody }))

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
