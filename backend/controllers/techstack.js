import * as techstack from "../models/techstack.js"
import { badRequest, notFound, serverError, collection, created, ok } from "../responses.js"
import { validateTechstackCreate, validateTechstackPatch, validateTechstackDelete } from "../validate.js"

export async function getTechstack(_req, res) {
    try {
        const rows = await techstack.list()
        return collection(res, rows.map(techstack.serialize))
    } catch (err) {
        return serverError(res, "Failed to fetch techstack", err)
    }
}

export async function postTechstackItem(_req, res) {
    const { values, error } = validateTechstackCreate(_req.body)
    if (error) return badRequest(res, error)

    try {
        const row = await techstack.create(values)
        return created(res, techstack.serialize(row), "Created")
    } catch (err) {
        return serverError(res, "Failed to create techstack item(s)", err)
    }
}

export async function patchTechstackItem(req, res) {
    const { values, error } = validateTechstackPatch(req.body, req.params.id)
    if (error) return badRequest(res, error)

    try {
        const row = await techstack.update(req.params.id, values)
        if (!row) return notFound(res, `No techstack item with id ${req.params.id}`)
        return ok(res, techstack.serialize(row), "Updated")
    } catch (err) {
        return serverError(res, "Failed to update techstack item", err)
    }
}

export async function deleteTechstackItem(req, res) {
    const { error } = validateTechstackDelete(req.body, req.params.id)
    if (error) return badRequest(res, error)

    try {
        const removed = await techstack.remove(req.params.id)
        if (!removed) return notFound(res, `No techstack item with id ${req.params.id}`)
        return ok(res, null, `Item with id ${req.params.id} has been deleted`)
    } catch (err) {
        return serverError(res, "Failed to delete techstack item", err)
    }
}
