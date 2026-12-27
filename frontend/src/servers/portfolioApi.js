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

// -----------------------------------------------------------------------
// "Is the API awake?" — a two-state store the UI can subscribe to.
//
// A read is called slow once it has either waited past SLOW_AFTER_MS or come
// back with a retryable failure. The threshold is what keeps the notice off
// the screen on an ordinary visit: a warm API answers in well under it, so
// nothing flashes up and away again.
//
// Deliberately a plain Set and a module-level count rather than a context:
// four components call these endpoints independently, and the notice has to
// reflect all of them at once without any of them knowing about the others.
// -----------------------------------------------------------------------
const SLOW_AFTER_MS = 2500

const statusListeners = new Set()
let slowReadsInFlight = 0
let apiStatus = "idle"

/** "waking" while at least one read is taking its time, otherwise "idle". */
export function getApiStatus() {
    return apiStatus
}

/** Subscribe to status changes. Returns the unsubscribe function. */
export function subscribeToApiStatus(listener) {
    statusListeners.add(listener)
    return () => statusListeners.delete(listener)
}

function publishStatus() {
    const next = slowReadsInFlight > 0 ? "waking" : "idle"
    if (next === apiStatus) return
    apiStatus = next
    for (const listener of statusListeners) listener(apiStatus)
}

/**
 * Count one read as slow at most once, and make sure it is counted back down
 * however the read ends. The returned `done` is safe to call twice.
 */
function trackSlowRead() {
    let counted = false

    const markSlow = () => {
        if (counted) return
        counted = true
        slowReadsInFlight++
        publishStatus()
    }

    const timer = setTimeout(markSlow, SLOW_AFTER_MS)

    return {
        markSlow,
        done: () => {
            clearTimeout(timer)
            if (!counted) return
            counted = false
            slowReadsInFlight--
            publishStatus()
        },
    }
}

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
    const slow = trackSlowRead()

    try {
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
                // No waiting out the threshold: a failure already answers the
                // question the notice asks.
                slow.markSlow()
                await sleep(backoff)
                continue
            }

            if (res.ok) return res.json()

            lastError = new Error(`HTTP ${res.status}`)
            if (!RETRYABLE_STATUS.has(res.status)) break

            const delay = retryDelay(res, attempt)
            if (delay === null) break
            slow.markSlow()
            await sleep(delay)
        }

        throw lastError
    } finally {
        // Every exit runs through here, including the throw: a read that is
        // over must never leave the notice on the screen.
        slow.done()
    }
}

export async function getSite() {
    const site = await getJson("/portfolio/site")

    return site.data
}

export async function getProfile() {
    const profile = await getJson("/portfolio/profile")

    return profile.data
}

/**
 * Fetch the resume PDF and hand the browser a download.
 *
 * The API caps downloads at three per caller per day and 
 * answers the fourth with a 429 and a JSON explanation.
 */
export async function downloadResume(filename = 'resume.pdf') {
    let res
    try {
        res = await fetch(`${API_URL}/portfolio/resume/download`, {
            signal: AbortSignal.timeout(30000),  // the API is on a free tier; a cold start is slow
        })
    } catch {
        return { ok: false, message: 'The download could not be reached. Please try again in a moment.' }
    }

    if (res.status === 429) {
        const body = await res.json().catch(() => ({}))
        return { ok: false, message: body.error ?? 'Daily download limit reached.' }
    }
    if (res.status === 404) {
        return { ok: false, message: 'There is no resume posted at the moment.' }
    }
    if (!res.ok) {
        return { ok: false, message: 'The download failed. Please try again in a moment.' }
    }

    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    // Give the click a moment to be acted on first.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)

    return { ok: true }
}
