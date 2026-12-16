// =============================================================================
// backend/controllers/site.js — request handling for /portfolio/site
//
// One row, seeded by migration 006, so there is no POST: the resource always
// exists and every write is a PATCH.
// =============================================================================

import * as site from "../models/site.js"
import { validateSitePatch } from "../validate.js"
import { ok, badRequest, notFound, serverError } from "../responses.js"

export async function getSite(_req, res) {
    try {
        const row = await site.read()
        // 404 only happens if 006's seeded row was manually deleted.
        if (!row) return notFound(res)
        return ok(res, site.serialize(row))
    } catch (err) {
        return serverError(res, "Failed to fetch site content", err)
    }
}

export async function patchSite(req, res) {
    const { values, error } = validateSitePatch(req.body)
    if (error) return badRequest(res, error)

    try {
        const row = await site.update(values)
        if (!row) return notFound(res)
        return ok(res, site.serialize(row), "Updated")
    } catch (err) {
        return serverError(res, "Failed to update site content", err)
    }
}
