
import * as profile from "../models/profile.js"
import * as resume from "../models/resume.js"
import { validateProfilePatch } from "../validate.js"
import { ok, badRequest, notFound, serverError } from "../responses.js"

// Two tables, one payload: the profile row and the resume file's metadata.
//
// They are fetched together rather than exposed as two endpoints because the
// page renders them as one block — the "Download resume" button needs the
// filename and the "is there one" boolean at the same moment as the copy
// beside it. Run in parallel; neither query depends on the other.
//
// `readMeta` never selects the PDF bytes, so this stays a small response even
// though the file lives in the same database.
async function readPayload() {
    const [row, resumeMeta] = await Promise.all([profile.read(), resume.readMeta()])
    if (!row) return null
    return profile.serialize(row, {
        resumeMeta,
        dailyDownloadLimit: resume.DAILY_DOWNLOAD_LIMIT,
    })
}

export async function getProfile(_req, res) {
    try {
        const payload = await readPayload()
        // 404 only happens if 005's seeded row was manually deleted.
        if (!payload) return notFound(res)
        return ok(res, payload)
    } catch (err) {
        return serverError(res, "Failed to fetch profile content", err)
    }
}

export async function patchProfile(req, res) {
    const { values, error } = validateProfilePatch(req.body)
    if (error) return badRequest(res, error)

    try {
        const row = await profile.update(values)
        if (!row) return notFound(res)
        // Re-read the resume metadata so a PATCH answers with the same shape a
        // GET does. A write that returns a different object than the read is
        // how a client ends up with two code paths for one resource.
        const resumeMeta = await resume.readMeta()
        return ok(
            res,
            profile.serialize(row, { resumeMeta, dailyDownloadLimit: resume.DAILY_DOWNLOAD_LIMIT }),
            "Updated"
        )
    } catch (err) {
        return serverError(res, "Failed to update profile content", err)
    }
}
