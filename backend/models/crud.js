// =============================================================================
// WHY TWO FACTORIES AND NOT ONE: `profile` and `site` are one row with an id
// this code owns (migrations 005, 006). `projects` and `techstack` are many
// rows with a server-assigned ULID. They share no method but `update`, so one
// "generic model" would be a union of two shapes with half its methods
// meaningless on any given table.
// =============================================================================

import { ulid } from "ulid"
import { pool } from "../db.js"
import { buildUpdateStatement } from "../validate.js"

// A resource that is exactly one row, addressed by a constant id.
export function singletonModel({ table, rowId, columns, setToNow }) {
    return {
        /** Reads the row; returns null if it is missing. */
        async read() {
            const { rows } = await pool.query(
                `SELECT ${columns} FROM ${table} WHERE id = $1`,
                [rowId]
            )
            return rows[0] ?? null
        },

         // Validate, update, return
        async update(values) {
            const { sql, params } = buildUpdateStatement(table, values, "id", rowId, {
                setToNow,
                returning: columns,
            })
            const { rows } = await pool.query(sql, params)
            return rows[0] ?? null
        },
    }
}

// A resource that is many rows, each with a server-assigned ULID.
export function collectionModel({ table, columns, writable, orderBy, setToNow }) {
    return {
        async list() {
            const { rows } = await pool.query(
                `SELECT ${columns} FROM ${table} ORDER BY ${orderBy}`
            )
            return rows
        },

        async get(id) {
            const { rows } = await pool.query(
                `SELECT ${columns} FROM ${table} WHERE id = $1`,
                [id]
            )
            return rows[0] ?? null
        },

        async create(values) {
            const cols = writable.filter((col) => values[col] !== undefined)
            const names = ["id", ...cols].join(", ")
            // $1 is the id, so the caller's `values` start at $2.
            const slots = ["$1", ...cols.map((_, i) => `$${i + 2}`)].join(", ")

            const { rows } = await pool.query(
                `INSERT INTO ${table} (${names}) VALUES (${slots}) ` +
                `RETURNING ${columns}`,
                [ulid(), ...cols.map((col) => values[col])]
            )
            return rows[0]
        },

        async update(id, values) {
            const { sql, params } = buildUpdateStatement(table, values, "id", id, {
                setToNow,
                returning: columns,
            })
            const { rows } = await pool.query(sql, params)
            return rows[0] ?? null
        },

        // Returns false if the id was unknown, so the controller can 404.
        async remove(id) {
            const { rowCount } = await pool.query(
                `DELETE FROM ${table} WHERE id = $1`,
                [id]
            )
            return rowCount > 0
        },
    }
}
