// =============================================================================
// backend/controllers/projects.js — request handling for /portfolio/projects
// =============================================================================

import * as projects from "../models/projects.js"
import { validateProjectCreate, validateProjectPatch } from "../validate.js"
import { collection, created, ok, badRequest, notFound, serverError } from "../responses.js"

export async function listProjects(_req, res) {
    try {
        const rows = await projects.list()
        return collection(res, rows.map(projects.serialize))
    } catch (err) {
        return serverError(res, "Failed to fetch projects", err)
    }
}

export async function createProject(req, res) {
    const { values, error } = validateProjectCreate(req.body)
    if (error) return badRequest(res, error)

    try {
        const row = await projects.create(values)
        return created(res, projects.serialize(row))
    } catch (err) {
        return serverError(res, "Failed to create project", err)
    }
}

export async function updateProject(req, res) {
    const { values, error } = validateProjectPatch(req.body)
    if (error) return badRequest(res, error)

    try {
        const row = await projects.update(req.params.id, values)
        if (!row) return notFound(res)
        return ok(res, projects.serialize(row), "Updated")
    } catch (err) {
        return serverError(res, "Failed to update project", err)
    }
}
