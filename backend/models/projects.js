// =============================================================================
// backend/models/projects.js — data access for portfolio projects
// =============================================================================

import { ulid } from "ulid"
import { pool } from "../db.js"
import { buildUpdateStatement } from "../validate.js"

const TABLE = "portfolio.projects"

export const serialize = (row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    url: row.url,
    tags: row.tags ?? [],
    datetime_created: row.created_at?.toISOString() ?? null,
})

export async function list() {
    const { rows } = await pool.query(
        `SELECT * FROM ${TABLE} ORDER BY created_at DESC`
    )
    return rows
}

export async function create(values) {
    // The server assigns the id.
    const id = ulid()

    const { rows } = await pool.query(
        `INSERT INTO ${TABLE} (id, title, description, url, tags) ` +
        "VALUES ($1, $2, $3, $4, $5) RETURNING *",
        [id, values.title, values.description ?? null, values.url ?? null, values.tags ?? null]
    )
    return rows[0]
}

/** Apply validated values to one project. Returns null if the id is unknown. */
export async function update(id, values) {
    const { sql, params } = buildUpdateStatement(TABLE, values, "id", id)
    const { rows } = await pool.query(sql, params)
    return rows[0] ?? null
}
