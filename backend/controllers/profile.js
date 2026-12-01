// =============================================================================
// backend/controllers/profile.js — request handling for /portfolio/profile
//
// As of this writing: one row, seeded by migration 005, so there is no POST: the
// resource always exists and every write is a PATCH.
// =============================================================================

import * as profile from "../models/profile.js"
import { validateProfilePatch } from "../validate.js"
import { ok, badRequest, notFound, serverError } from "../responses.js"

export async function getProfile(_req, res) {
    try {
        const row = await profile.read()
        // 404 only happens if 005's seeded row was manually deleted.
        if (!row) return notFound(res)
        return ok(res, profile.serialize(row))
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
        return ok(res, profile.serialize(row), "Updated")
    } catch (err) {
        return serverError(res, "Failed to update profile content", err)
    }
}
