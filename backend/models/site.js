import { pool } from "../db.js"
import { buildUpdateStatement } from "../validate.js"

const TABLE = "portfolio.site"

// One row, constant id (see migration 006). 
const ROW_ID = "site"

const COLUMNS = "status, cheek, updated_at"

export const serialize = (row) => ({
    status: row.status,
    cheek: row.cheek,
    // Server-owned (see validate.js), exposed as an explicit ISO instant so the
    // format is this module's decision rather than whatever JSON.stringify does
    // to a `Date`.
    lastUpdated: row.updated_at?.toISOString() ?? null,
})

/** Read the site row. Returns null if it is missing. */
export async function read() {
    const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE id = $1`,
        [ROW_ID]
    )
    return rows[0] ?? null
}

/**
 * Apply validated values to the site row and return the updated row, or null if
 * it is missing.
 */
export async function update(values) {
    // The id is this module's literal, never the caller's.
    const { sql, params } = buildUpdateStatement(TABLE, values, "id", ROW_ID, {
        setToNow: "updated_at",
        returning: COLUMNS,
    })
    const { rows } = await pool.query(sql, params)
    return rows[0] ?? null
}
