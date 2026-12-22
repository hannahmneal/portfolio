import { singletonModel } from "./crud.js"

const COLUMNS = "status, cheek, updated_at"

// One row, constant id (see migration 006).
const { read, update } = singletonModel({
    table: "portfolio.site",
    rowId: "site",
    columns: COLUMNS,
    setToNow: "updated_at",
})

export { read, update }

export const serialize = (row) => ({
    status: row.status,
    cheek: row.cheek,
    // Server-owned (see validate.js), exposed as an explicit ISO instant so the
    // format is this module's decision rather than whatever JSON.stringify does
    // to a `Date`.
    datetime_updated: row.updated_at?.toISOString() ?? null,
})
