// Always relative: "/api" is served by the Vite dev proxy locally and by
// functions/api/[[path]].js in production. Neither path puts the API key in
// the browser.
const API_URL = "/api"

// -----------------------------------------------------------------------
// Retry policy for the read endpoints.
//
// WHY: the API runs on Render's free tier, so the first request after a
// deploy (or after the instance has slept) waits on a cold start that takes
// longer than the Pages proxy is willing to hold a connection. The proxy
// gives up and answers 502, and without a retry the page renders its
// fallback text and stays that way until the visitor reloads by hand.
//
// The delays are long enough to outlast a cold start rather than to paper
// over a fast failure: one attempt plus three retries, waiting roughly a
// minute in total in the worst case, and nothing at all when the first
// attempt succeeds.
// -----------------------------------------------------------------------
const RETRY_DELAYS_MS = [2000, 6000, 12000]
const ATTEMPT_TIMEOUT_MS = 12000

// Retried because each one means "not now", not "not ever": 429 from the
// API's rate limiter, and the gateway statuses the Pages proxy returns when
// the upstream is unreachable or still starting. Every other status is the
// API's considered answer and is handed back as-is.
const RETRYABLE_STATUS = new Set([429, 502, 503, 504])

// A 429 carrying a long Retry-After is a limit the visitor has genuinely
// spent, not a cold start. Waiting it out would hang the page, so give up and
// let the caller render its fallback.
const MAX_HONOURED_RETRY_AFTER_MS = 30000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * How long to wait before the next attempt, or null to stop retrying.
 * A Retry-After from the server wins over the backoff schedule: it is the one
 * party that knows when its own window resets.
 */
function retryDelay(res, attempt) {
    const backoff = RETRY_DELAYS_MS[attempt]
    if (backoff === undefined) return null

    const header = res.headers?.get?.("retry-after")
    const seconds = header === null || header === undefined ? NaN : Number(header)
    if (Number.isFinite(seconds) && seconds >= 0) {
        const wait = seconds * 1000
        if (wait > MAX_HONOURED_RETRY_AFTER_MS) return null
        return Math.max(wait, backoff)
    }

    return backoff
}

/**
 * GET a JSON endpoint, retrying while the failure looks temporary.
 *
 * Throws on a response that is still not ok once the retries are spent, so
 * callers keep the plain `.then`/`.catch` they already have.
 */
async function getJson(path) {
    let lastError

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
        let res
        try {
            res = await fetch(`${API_URL}${path}`, {
                signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
            })
        } catch (err) {
            // A timeout or a dropped connection: the same "not now" as a 502.
            lastError = err
            const backoff = RETRY_DELAYS_MS[attempt]
            if (backoff === undefined) break
            await sleep(backoff)
            continue
        }

        if (res.ok) return res.json()

        lastError = new Error(`HTTP ${res.status}`)
        if (!RETRYABLE_STATUS.has(res.status)) break

        const delay = retryDelay(res, attempt)
        if (delay === null) break
        await sleep(delay)
    }

    throw lastError
}

export async function getSite() {
    const site = await getJson("/portfolio/site")

    return site.data
}

export async function getProfile() {
    const profile = await getJson("/portfolio/profile")

    return profile.data
}
