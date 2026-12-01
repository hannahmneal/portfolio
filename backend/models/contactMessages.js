// =============================================================================
// backend/models/contactMessages.js — data access for contact form submissions
// =============================================================================

import { ulid } from "ulid"
import { pool } from "../db.js"

const TABLE = "portfolio.contact_messages"

/** Store one contact message. */
export async function create(values) {
    const id = ulid()

    await pool.query(
        `INSERT INTO ${TABLE} (id, name, email, message) VALUES ($1, $2, $3, $4)`,
        [id, values.name, values.email, values.message]
    )
}
