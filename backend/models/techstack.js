import { collectionModel } from "./crud.js"

// Explicit column list rather than `SELECT *`. Unlike profile, `id` IS in the
// list: it is per-row here, every response carries it, and DELETE and PATCH
// address it.
const COLUMNS =
    "id, name, summary, link, category, icon, employers, projects, " +
    "created_at, updated_at"

// `id`, `created_at` and `updated_at` are server-owned and are
// absent here
const WRITABLE = ["name", "summary", "link", "category", "icon", "employers", "projects"]

const model = collectionModel({
    table: "portfolio.techstack",
    columns: COLUMNS,
    writable: WRITABLE,
    // Newest item first, matching GET /portfolio/projects.
    orderBy: "created_at DESC",
    setToNow: "updated_at",
})

// Safe to destructure: the methods are closures over the config above and none
// of them reads `this`.
export const { list, get, create, update, remove } = model

export const serialize = (row) => ({
    id: row.id,
    name: row.name,
    summary: row.summary,
    link: row.link,
    category: row.category,
    icon: row.icon,
    // NOT NULL DEFAULT '{}' in migration 007, so both are always arrays.
    employers: row.employers ?? [],
    projects: row.projects ?? [],
    // Server-owned columns, exposed as explicit ISO instants so the format is
    // this module's decision rather than whatever JSON.stringify does to a
    // `Date`.
    datetime_created: row.created_at?.toISOString() ?? null,
    datetime_updated: row.updated_at?.toISOString() ?? null,
})
