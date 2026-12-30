import * as resume from "../models/resume.js"
import { clientKey } from "../clientKey.js"
import { ok, created, notFound, badRequest, serverError, fail } from "../responses.js"

const serializeMeta = (row) => ({
    available: true,
    filename: row.filename,
    contentType: row.content_type,
    byteSize: row.byte_size,
    sha256: row.sha256,
    datetimeUpdated: row.updated_at?.toISOString() ?? null,
    dailyDownloadLimit: resume.DAILY_DOWNLOAD_LIMIT,
})

const NOT_UPLOADED = {
    available: false,
    filename: null,
    contentType: null,
    byteSize: null,
    sha256: null,
    datetimeUpdated: null,
    dailyDownloadLimit: resume.DAILY_DOWNLOAD_LIMIT,
}

export async function getResume(_req, res) {
    try {
        const row = await resume.readMeta()
        // 200 with `available: false`, not a 404.
        return ok(res, row ? serializeMeta(row) : NOT_UPLOADED)
    } catch (err) {
        return serverError(res, "Failed to read resume metadata", err)
    }
}

// Upload or replace the resume.
export async function uploadResume(req, res) {
    const body = req.body
    if (!Buffer.isBuffer(body) || body.length === 0) {
        return badRequest(res, "Request body must be the PDF itself, sent as application/pdf")
    }
    if (body.length < 1024) {
        return badRequest(res, "That file is too small to be a resume; it is probably truncated")
    }
    if (!resume.looksLikePdf(body)) {
        return badRequest(res, "Body does not start with %PDF-; only PDFs are accepted")
    }

    const requested = typeof req.query.filename === "string" ? req.query.filename : ""
    const base = requested.replace(/[^A-Za-z0-9._-]/g, "").replace(/^\.+/, "").slice(0, 100)
    const filename = base.toLowerCase().endsWith(".pdf") ? base : `${base || "HNeal Resume"}.pdf`

    try {
        const row = await resume.replaceFile({
            filename,
            contentType: "application/pdf",
            bytes: body,
        })
        return created(res, serializeMeta(row), "Resume stored")
    } catch (err) {
        return serverError(res, "Failed to store resume", err)
    }
}

export async function deleteResume(_req, res) {
    try {
        const removed = await resume.removeFile()
        if (!removed) return notFound(res, "No resume is stored")
        return ok(res, NOT_UPLOADED, "Resume removed")
    } catch (err) {
        return serverError(res, "Failed to remove resume", err)
    }
}

// Serve the PDF, counting it against the caller's daily allowance.
// ORDER MATTERS HERE. The conditional-request check runs BEFORE the counter, so
// a browser that already holds the file and is only revalidating gets a 304 and
// spends nothing. The counter then runs before the row with the bytes is read,
// so a caller over the cap is turned away without the database ever loading the
// file.
export async function downloadResume(req, res) {
    try {
        const meta = await resume.readMeta()
        if (!meta) return notFound(res, "No resume is available to download")

        // A strong validator: the hash of the exact bytes, so it changes
        // only when the file does.
        const etag = `"${meta.sha256}"`
        if (req.get("if-none-match") === etag) {
            res.set("ETag", etag)
            return res.status(304).end()
        }

        const attempt = await resume.recordAttempt(clientKey(req))
        res.set("X-RateLimit-Limit", String(attempt.limit))
        res.set("X-RateLimit-Remaining", String(attempt.remaining))

        if (!attempt.allowed) {
            console.warn(`Resume download refused: ${clientKey(req)} is at ${attempt.count} today`)
            return fail(
                res,
                429,
                `Daily download limit reached (${attempt.limit} per day). ` +
                "Email me and I will send you a copy."
            )
        }

        const row = await resume.readFile()
        // The file could have been deleted between the two reads. Rare, but the
        // alternative is sending `undefined` as a response body.
        if (!row) return notFound(res, "No resume is available to download")

        res.set({
            "Content-Type": row.content_type,
            "Content-Length": String(row.byte_size),
            "Content-Disposition": `attachment; filename="${row.filename}"`,
            ETag: etag,
            // Private and brief: a shared cache holding this would serve copies
            // the ledger never counted, which is the whole point of the ledger.
            "Cache-Control": "private, max-age=300",
            "X-Content-Type-Options": "nosniff",
            // This file is a person's contact details in a box. Keep it out of
            // search indexes and AI crawlers that honour the header.
            "X-Robots-Tag": "noindex, nofollow, noarchive, noai, noimageai",
        })
        // res.end, NOT res.send. Express' `send` computes its own ETag from
        // the body and overwrites the header set above, so the sha256 validator
        // never reaches the browser and the 304 branch can never match — the
        // revalidation path silently stops working and every visit spends an
        // allowance. `end` is the raw write, and Content-Type and
        // Content-Length are already set, which is all `send` would have added.
        res.status(200).end(row.bytes)

        // After the response, and failures are swallowed: a housekeeping delete
        // must never turn a download that already succeeded into a logged error.
        resume.prune().catch((err) => console.warn("Resume ledger prune failed:", err.message))
    } catch (err) {
        return serverError(res, "Failed to download resume", err)
    }
}
