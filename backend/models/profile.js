// =============================================================================
// backend/models/profile.js — data access for the profile content block
//
// The model owns the SQL and the row-to-payload mapping; the controller owns
// the request and the status code. Nothing here touches req or res, which is
// what makes it callable from a test, a script or a future second caller
// without going through HTTP.
// =============================================================================

import { pool } from "../db.js"
import { buildUpdateStatement } from "../validate.js"

const TABLE = "portfolio.profile"

// There is one row and its id is a constant, so no caller ever supplies it.
const ROW_ID = "profile"

// Explicit column list rather than `SELECT *`: `id` is a constant and a column
// added by a later migration should reach the public site only when this list
// says so.
const COLUMNS =
    "banner, tagline, greeting, summary, status, cheek, resume, contact, updated_at"

// TODO: `techStack` (issue #73)
export const serialize = (row) => ({
    banner: row.banner,
    tagline: row.tagline,
    greeting: row.greeting,
    summary: row.summary,
    status: row.status,
    cheek: row.cheek,
    // The column is server-owned (see validate.js), exposed as an explicit ISO
    // instant, so the format is this module's decision rather than whatever
    // JSON.stringify does to a `Date`.
    lastUpdated: row.updated_at?.toISOString() ?? null,
    resume: row.resume ?? {},
    contact: row.contact ?? {},
})

/** Read the profile row. Returns null if it is missing. */
export async function read() {
    const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = $1`,
        [ROW_ID]
    )
    return rows[0] ?? null
}

/**
 * Apply validated values to the profile row and return the updated row, or
 * null if it is missing.
 */
export async function update(values) {
    // The id is this module's literal, never the caller's: the CHECK on the
    // primary key means 'profile' is the only row that can exist.
    const { sql, params } = buildUpdateStatement(TABLE, values, "id", ROW_ID, {
        setToNow: "updated_at",
        returning: COLUMNS,
    })
    const { rows } = await pool.query(sql, params)
    return rows[0] ?? null
}
