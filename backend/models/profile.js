import { singletonModel } from "./crud.js"

// Explicit column list rather than `SELECT *`: `id` is a constant and a column
// added by a later migration should reach the public site only when this list
// says so.
const COLUMNS =
    "banner, tagline, greeting, summary, resume, contact, updated_at"

const { read, update } = singletonModel({
    table: "portfolio.profile",
    rowId: "profile",
    columns: COLUMNS,
    setToNow: "updated_at",
})

export { read, update }

export const serialize = (row) => ({
    banner: row.banner,
    tagline: row.tagline,
    greeting: row.greeting,
    summary: row.summary,
    // The column is server-owned (see validate.js), exposed as an explicit ISO
    // instant, so the format is this module's decision rather than whatever
    // JSON.stringify does to a `Date`.
    datetime_updated: row.updated_at?.toISOString() ?? null,
    resume: row.resume ?? {},
    contact: row.contact ?? {},
})
