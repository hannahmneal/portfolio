import { singletonModel } from "./crud.js"

// Explicit column list rather than `SELECT *`: `id` is a constant and a column
// added by a later migration should reach the public site only when this list
// says so.
const COLUMNS =
    "banner, tagline, greeting, summary, about, resume, contact, updated_at"

const { read, update } = singletonModel({
    table: "portfolio.profile",
    rowId: "profile",
    columns: COLUMNS,
    setToNow: "updated_at",
})

export { read, update }

// Where the public site fetches the PDF. A site-relative path, not an absolute
// URL.
const DOWNLOAD_PATH = "/api/portfolio/resume/download"


// Build the `mailto:` URL the Contact link opens.
export function mailtoUrl(contact) {
    const address = contact?.email
    if (!address) return null
    const params = []
    if (contact.emailSubject) params.push(`subject=${encodeURIComponent(contact.emailSubject)}`)
    if (contact.emailBody) params.push(`body=${encodeURIComponent(contact.emailBody)}`)
    return `mailto:${address}${params.length ? `?${params.join("&")}` : ""}`
}


// Shape the contact block for the page.
function serializeContact(contact) {
    const block = contact ?? {}
    const links = Array.isArray(block.links) ? block.links : []
    return {
        email: block.email ?? null,
        mailto: mailtoUrl(block),
        links: links
            .filter((link) => link?.display !== false)
            .map((link) => ({
                label: link.label,
                url: link.url,
                icon: link.icon ?? null,
            })),
    }
}

// Shape the resume block.
function serializeResume(resume, meta, dailyLimit) {
    const block = resume ?? {}
    return {
        available: Boolean(meta),
        downloadUrl: meta ? DOWNLOAD_PATH : null,
        filename: meta?.filename ?? null,
        byteSize: meta?.byte_size ?? null,
        datetimeUpdated: meta?.updated_at?.toISOString() ?? null,
        dailyDownloadLimit: dailyLimit,
        text: block.text ?? null,
        viewAsText: block.viewAsText ?? false,
    }
}

export const serialize = (row, { resumeMeta = null, dailyDownloadLimit = null } = {}) => ({
    banner: row.banner,
    tagline: row.tagline,
    greeting: row.greeting,
    summary: row.summary,
    // The About page's body copy. It rides on /profile rather than getting its
    // own endpoint because issue #148 settled that Home and About are one
    // content block viewed two ways, not two resources.
    about: row.about,
    // The column is server-owned (see validate.js), exposed as an explicit ISO
    // instant, so the format is this module's decision rather than whatever
    // JSON.stringify does to a `Date`.
    datetime_updated: row.updated_at?.toISOString() ?? null,
    resume: serializeResume(row.resume, resumeMeta, dailyDownloadLimit),
    contact: serializeContact(row.contact),
})
