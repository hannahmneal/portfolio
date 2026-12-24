import * as techstack from "../models/techstack.js"
import { badRequest, serverError, collection, created } from "../responses.js"
import { validateTechstackCreate } from "../validate.js"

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
        serverError(res, "Failed to create techstack item(s)", err)
    }
}

