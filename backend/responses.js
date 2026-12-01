// =============================================================================
// To override a shape for one endpoint, write that reply in its controller and
// leave these alone; these are the default, not a rule.
//
// `respond` and `fail` are the only two functions that build a body. Everything
// else is one line that delegates to one of them, so the response shape is
// literally written once and a field added here appears on every route at once.
//
// An endpoint needing a status nothing wraps yet does NOT need a new helper
// added here:
//
//   respond(res, 202, job, "Queued")      // 202 Accepted
//   fail(res, 403, "Forbidden")           // 403
// =============================================================================

/**
 * Build a success response.
*/

// `extra` carries siblings of `data` (`count` on a collection). It is spread
// last but cannot overwrite `statusCode`.
export function respond(res, statusCode, data, message = "OK", extra = {}) {
    if (!Number.isInteger(statusCode) || statusCode < 200 || statusCode > 299) {
        throw new TypeError(
            `respond() is the success path and takes a 2xx status, got ${statusCode}. ` +
            "Use fail() for errors."
        )
    }
    return res.status(statusCode).json({ data, message, ...extra, statusCode })
}

/**
 * Build a failure response.
 */
export function fail(res, statusCode, error) {
    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
        throw new TypeError(
            `fail() takes a 4xx or 5xx status, got ${statusCode}. ` +
            "Use respond() for successes."
        )
    }
    return res.status(statusCode).json({ error })
}

// --- successes ---------------------------------------------------------------

/** 200 with a single object. */
export const ok = (res, data, message = "OK") => respond(res, 200, data, message)

/** 201 with the created object. */
export const created = (res, data, message = "Created") => respond(res, 201, data, message)

/**
 * 200 with a list. `count` is the length of this payload, not a total across
 * pages.
 */
export const collection = (res, items, message = "OK") =>
    respond(res, 200, items, message, { count: items.length })

// --- failures ----------------------------------------------------------------

/** 400: the key was accepted and the body was wrong. */
export const badRequest = (res, error) => fail(res, 400, error)

/** 404: no such route, or no such row. */
export const notFound = (res, error = "Not found") => fail(res, 404, error)

/**
 * 500. The message reaches the client; the error reaches the logs and stays
 * there, because a driver error can name columns, constraints and the host.
 */
export function serverError(res, error, cause) {
    if (cause) console.error(`${error}:`, cause)
    return fail(res, 500, error)
}
