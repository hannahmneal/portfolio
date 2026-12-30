// =============================================================================
// backend/clientKey.js — one definition of "which caller is this"
//
// Used by the rate limiters in server.js and by the resume download ledger. It
// lives in its own file because the two must agree: if the limiter buckets by
// one key and the ledger counts by another, a caller is two different people
// depending on which limit you ask about.
//
// WHY THIS IS TRUSTWORTHY DESPITE `trust proxy`: trusting the proxy chain means
// req.ip comes from X-Forwarded-For, which a direct caller could forge. They
// cannot reach this API without a key, and the public path — the Pages Function
// — builds its upstream headers from scratch and sets X-Forwarded-For from
// Cloudflare's own CF-Connecting-IP, discarding whatever the visitor sent. So
// the only callers who can forge this header already hold a credential.
// =============================================================================

import { ipKeyGenerator } from "express-rate-limit"

// /56 rather than a bare address: an IPv6 client is routinely handed a whole
// prefix and can rotate inside it for free, which would make a per-address
// limit no limit at all.
export const clientKey = (req) => ipKeyGenerator(req.ip ?? "unknown", 56)
