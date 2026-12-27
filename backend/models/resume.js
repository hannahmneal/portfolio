import { createHash } from "node:crypto"
import { pool } from "../db.js"

const FILE_TABLE = "portfolio.resume_file"
const LEDGER_TABLE = "portfolio.resume_downloads"
const ROW_ID = "resume"

// How many downloads one caller gets per UTC day.
export const DAILY_DOWNLOAD_LIMIT = Number(process.env.RESUME_DOWNLOAD_LIMIT ?? 3)

// Guard against an empty or truncated upload being stored as a valid resume.
export const MAX_PDF_BYTES = 5 * 1024 * 1024
const MIN_PDF_BYTES = 1024

// Every PDF begins with these five bytes. Checked because the content-type
// header is the uploader's claim about the body, not a fact about it.
const PDF_MAGIC = Buffer.from("%PDF-")

export function looksLikePdf(buffer) {
    return Buffer.isBuffer(buffer) && buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
}

/**
 * Metadata only — deliberately NOT the bytes.
 *
 * GET /portfolio/profile calls this on every page load, and `bytes` is the one
 * column on the row that is large. Selecting it here would put the whole PDF
 * on the wire for every visitor who never clicks download.
 */
export async function readMeta() {
    const { rows } = await pool.query(
        `SELECT filename, content_type, byte_size, sha256, updated_at
           FROM ${FILE_TABLE} WHERE id = $1`,
        [ROW_ID]
    )
    return rows[0] ?? null
}

/** The row including its bytes. Only the download route calls this. */
export async function readFile() {
    const { rows } = await pool.query(
        `SELECT filename, content_type, bytes, byte_size, sha256, updated_at
           FROM ${FILE_TABLE} WHERE id = $1`,
        [ROW_ID]
    )
    return rows[0] ?? null
}

/**
 * Store a new resume, replacing whatever was there.
 *
 * An UPSERT rather than a DELETE then an INSERT: the CHECK on the primary key
 * means there is only ever one row to collide with, and doing it in one
 * statement leaves no window in which the site has no resume at all.
 */
export async function replaceFile({ filename, contentType, bytes }) {
    const sha256 = createHash("sha256").update(bytes).digest("hex")
    const { rows } = await pool.query(
        `INSERT INTO ${FILE_TABLE} (id, filename, content_type, bytes, byte_size, sha256, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (id) DO UPDATE SET
             filename     = EXCLUDED.filename,
             content_type = EXCLUDED.content_type,
             bytes        = EXCLUDED.bytes,
             byte_size    = EXCLUDED.byte_size,
             sha256       = EXCLUDED.sha256,
             updated_at   = now()
         RETURNING filename, content_type, byte_size, sha256, updated_at`,
        [ROW_ID, filename, contentType, bytes, bytes.length, sha256]
    )
    return rows[0]
}

export async function removeFile() {
    const { rowCount } = await pool.query(`DELETE FROM ${FILE_TABLE} WHERE id = $1`, [ROW_ID])
    return rowCount > 0
}

/**
 * Count this caller's attempt for today and report whether it is allowed.
 *
 * The increment and the check are ONE statement on purpose. Reading the count
 * and then updating it is a race: two requests arriving together both read 3
 * and both decide they are the fourth-but-allowed. `ON CONFLICT DO UPDATE`
 * makes the row lock do the work, and `RETURNING` hands back the number this
 * request actually got.
 *
 * The rejected attempt is counted too.
 */
export async function recordAttempt(clientKey, limit = DAILY_DOWNLOAD_LIMIT) {
    const { rows } = await pool.query(
        `INSERT INTO ${LEDGER_TABLE} (day, client_key, count, last_at)
         VALUES ((now() AT TIME ZONE 'utc')::date, $1, 1, now())
         ON CONFLICT (day, client_key) DO UPDATE SET
             count   = ${LEDGER_TABLE}.count + 1,
             last_at = now()
         RETURNING count`,
        [clientKey]
    )
    const count = rows[0].count
    return { count, limit, allowed: count <= limit, remaining: Math.max(0, limit - count) }
}

/**
 * Drop ledger rows older than a week.
 *
 * Called opportunistically from the download route rather than on a schedule:
 * this project has no job runner, and a table that is only written by downloads
 * is best pruned by a download. The window is a week.
 */
export async function prune() {
    await pool.query(
        `DELETE FROM ${LEDGER_TABLE} WHERE day < (now() AT TIME ZONE 'utc')::date - 7`
    )
}
