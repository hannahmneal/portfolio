// =============================================================================
// backend/controllers/contact.js — request handling for /portfolio/contact
// =============================================================================

import * as contactMessages from "../models/contactMessages.js"
import { validateContact } from "../validate.js"
import { created, badRequest, serverError } from "../responses.js"

const ACCEPTED = { received: true }

export async function submitContact(req, res) {
    const { values, error, spam } = validateContact(req.body)

    if (spam) {
        console.warn(`Discarded honeypot contact submission from ${req.ip}`)
        return created(res, ACCEPTED, "Received")
    }
    if (error) return badRequest(res, error)

    try {
        await contactMessages.create(values)
        return created(res, ACCEPTED, "Received")
    } catch (err) {
        return serverError(res, "Failed to save message", err)
    }
}
