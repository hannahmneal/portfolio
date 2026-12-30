// =============================================================================
// backend/validate.js — input validation for write routes
//
// Writes accept caller-supplied objects, so every field a caller may set is
// listed explicitly here. Nothing iterates over req.body.
// =============================================================================

// Longest a single string may be
const MAX_CHARS = {
    title: 200,
    description: 5000,
    url: 2048,
    tag: 40,
    name: 100,
    email: 254,
    message: 5000,
    banner: 200,
    tagline: 300,
    greeting: 200,
    summary: 5000,
    about: 20_000,
    status: 100,
    cheek: 200,
    resumeText: 10_000,
    linkLabel: 40,
    linkIcon: 40,
    emailSubject: 120,
    emailBody: 600,
    // techstack
    link: 2048,
    category: 40,
    icon: 100,
    employer: 100,
    project: 100,
}

// How many entries an array field may hold. (Items, not characters.)
const MAX_ITEMS = {
    tags: 20,
    links: 25,
    // techstack
    employers: 10,
    projects: 25
}

// Rejects obvious junk; does not validate that the string is an email addr.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function textField(value, field, { required = false } = {}) {
    if (value === undefined || value === null) {
        return required ? { error: `${field} is required` } : { skip: true }
    }
    if (typeof value !== "string") return { error: `${field} must be a string` }
    const trimmed = value.trim()
    if (required && trimmed.length === 0) return { error: `${field} is required` }
    // A field with no entry in MAX_CHARS would otherwise be silently uncapped:
    // `length > undefined` is always false. Fail loudly instead, at the first
    // request that touches the new field rather than never.
    if (MAX_CHARS[field] === undefined) throw new Error(`no length limit defined for ${field}`)
    if (trimmed.length > MAX_CHARS[field]) {
        return { error: `${field} must be ${MAX_CHARS[field]} characters or fewer` }
    }
    return { value: trimmed }
}

function textArrayField(value, field, entryName) {
    const maxEntries = MAX_ITEMS[field]
    const maxChars = MAX_CHARS[entryName]

    if (maxEntries === undefined) throw new Error(`No item limit defined for ${field}`)
    if (maxChars === undefined) throw new Error(`No length limit defined for ${entryName}`)

    if (value === undefined || value === null) return { skip: true }  // means 'the caller did not mention this field - leave it out of the SQL entirely'; it makes PATCH a partial update instead of a full replace.
    if (!Array.isArray(value)) return { error: `${field} must be an array of strings` }
    if (value.length > maxEntries) {
        return { error: `${field} must be ${maxEntries} entries or fewer` }
    }

    const out = []
    for (const entry of value) {
            if (typeof entry !== "string") return { error: `${field} may only contain strings` }
            
            const trimmed = entry.trim()
            
            if (trimmed.length === 0) continue
            if (trimmed.length > maxChars) {
                return  { error: `Each ${field} entry must be ${maxChars} characters or fewer` }
            }
            out.push(trimmed)
    }
    return { value: out }
}

function httpUrl(value, field) {
    const t = textField(value, field)
    if (t.error || t.skip) return t
    if (t.value === "") return { value: null }
    let parsed
    try {
        parsed = new URL(t.value)
    } catch {
        return { error: `${field} must be a valid URL` }
    }
    // Reject `javascript:`, `data:` and friends. These values are rendered as
    // links on the public site, so a stored `javascript:` URL would be an XSS
    // vector against visitors.
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { error: `${field} must be an http(s) URL` }
    }
    return { value: parsed.toString() }
}

function tagList(value, field) {
    if (value === undefined || value === null) return { skip: true }
    if (!Array.isArray(value)) return { error: `${field} must be an array of strings` }
    if (value.length > MAX_ITEMS.tags) {
        return { error: `${field} must have ${MAX_ITEMS.tags} entries or fewer` }
    }
    const out = []
    for (const entry of value) {
        if (typeof entry !== "string") return { error: `${field} must contain only strings` }
        const trimmed = entry.trim()
        if (trimmed.length === 0) continue
        if (trimmed.length > MAX_CHARS.tag) {
            return { error: `each ${field} entry must be ${MAX_CHARS.tag} characters or fewer` }
        }
        out.push(trimmed)
    }
    return { value: out }
}

function booleanField(value, field) {
    if (value === undefined || value === null) return { skip: true }
    if (typeof value !== "boolean") return { error: `${field} must be a boolean` }
    return { value }
}

/**
 * Validate a nested object against its own field map. Used for the two jsonb
 * columns on `profile`.
 */
function nestedObject(value, field, fields) {
    if (value === undefined || value === null) return { skip: true }
    if (typeof value !== "object" || Array.isArray(value)) {
        return { error: `${field} must be an object` }
    }
    const unknown = Object.keys(value).filter(
        (k) => !Object.prototype.hasOwnProperty.call(fields, k)
    )
    if (unknown.length > 0) {
        return { error: `unknown field(s) in ${field}: ${unknown.join(", ")}` }
    }
    const out = {}
    for (const [key, check] of Object.entries(fields)) {
        const result = check(value[key])
        if (result.error) return { error: result.error }
        if (result.skip) continue
        out[key] = result.value
    }
    return { value: out }
}

const RESUME_FIELDS = {
    text: (v) => textField(v, "resumeText"),
    viewAsText: (v) => booleanField(v, "viewAsText"),
}

// A link's own fields. `icon` names a glyph the site already ships (the
// frontend maps the name; an unknown one renders no icon rather than breaking
// the row). `display` is the soft delete issue #148 asks for: false keeps the
// link in the data and off the page, so hiding LinkedIn for a week does not
// mean retyping the URL afterwards.
const LINK_KEYS = new Set(["label", "url", "icon", "display"])

function contactLink(value, index) {
    const where = `contact.links[${index}]`
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return { error: `${where} must be an object` }
    }
    const unknown = Object.keys(value).filter((k) => !LINK_KEYS.has(k))
    if (unknown.length > 0) {
        return { error: `unknown field(s) in ${where}: ${unknown.join(", ")}` }
    }
    const label = textField(value.label, "linkLabel", { required: true })
    if (label.error) return { error: `${where}: ${label.error}` }
    const url = httpUrl(value.url, "url")
    if (url.error) return { error: `${where}: ${url.error}` }
    if (url.skip || url.value === null) return { error: `${where}: url is required` }

    const icon = textField(value.icon, "linkIcon")
    if (icon.error) return { error: `${where}: ${icon.error}` }
    const display = booleanField(value.display, "display")
    if (display.error) return { error: `${where}: ${display.error}` }

    return {
        value: {
            label: label.value,
            url: url.value,
            icon: icon.skip ? null : icon.value,
            display: display.skip ? true : display.value,
        },
    }
}

function contactLinks(value) {
    if (value === undefined || value === null) return { skip: true }
    if (!Array.isArray(value)) return { error: "contact.links must be an array" }
    if (value.length > MAX_ITEMS.links) {
        return { error: `contact.links must have ${MAX_ITEMS.links} entries or fewer` }
    }
    const out = []
    for (const [index, entry] of value.entries()) {
        const result = contactLink(entry, index)
        if (result.error) return result
        out.push(result.value)
    }
    return { value: out }
}

const CONTACT_FIELDS = {
    email: (v) => {
        const t = textField(v, "email")
        if (t.error || t.skip) return t
        // Clears the address, rather than storing "" and rendering a `mailto:` 
        // link to nowhere.
        if (t.value === "") return { value: null }
        if (!EMAIL.test(t.value)) return { error: "email must be a valid address" }
        return { value: t.value }
    },
    emailSubject: (v) => textField(v, "emailSubject"),
    emailBody: (v) => textField(v, "emailBody"),
    links: contactLinks,
}

/**
 * The only columns a caller (who/what has a valid key and sent the request) may 
 * set on `profile`.
 *
 * `resume` and `contact` replace the stored object wholly.
 */
const PROFILE_FIELDS = {
    banner: (v) => textField(v, "banner"),
    tagline: (v) => textField(v, "tagline"),
    greeting: (v) => textField(v, "greeting"),
    summary: (v) => textField(v, "summary"),
    about: (v) => textField(v, "about"),
    resume: (v) => nestedObject(v, "resume", RESUME_FIELDS),
    contact: (v) => nestedObject(v, "contact", CONTACT_FIELDS),
}


const SITE_FIELDS = {
    status: (v) => textField(v, "status"),
    cheek: (v) => textField(v, "cheek"),
}

// `id` and `created_at` are assigned by the server.
const PROJECT_FIELDS = {
    title: (v, required) => textField(v, "title", { required }),
    description: (v) => textField(v, "description"),
    url: (v) => httpUrl(v, "url"),
    tags: (v) => tagList(v, "tags"),
}

const TECHSTACK_FIELDS = {
    name: (v, required) => textField(v, "name", { required }),
    summary: (v) => textField(v, "summary"),
    link: (v) => httpUrl(v, "link"),
    category: (v) => textField(v, "category"),
    icon: (v) => textField(v, "icon"),
    employers: (v) => textArrayField(v, "employers", "employer"),
    projects: (v) => textArrayField(v, "projects", "project")
}

function collectValidatedFields(body, fields, requiredFields) {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        return { error: "request body must be a JSON object" }
    }
    const unknown = Object.keys(body).filter(
        (k) => !Object.prototype.hasOwnProperty.call(fields, k)
    )
    // Reject unknown fields rather than ignoring them.
    if (unknown.length > 0) {
        return { error: `unknown field(s): ${unknown.join(", ")}` }
    }

    const values = {}
    for (const [field, check] of Object.entries(fields)) {
        const result = check(body[field], requiredFields.includes(field))
        if (result.error) return { error: result.error }
        if (result.skip) continue
        values[field] = result.value
    }
    return { values }
}

/** Validate a project create. Returns { values } or { error }. */
export function validateProjectCreate(body) {
    const result = collectValidatedFields(body, PROJECT_FIELDS, ["title"])
    if (result.error) return result
    if (result.values.title === undefined) return { error: "title is required" }
    return result
}

/** Validate a project patch: any subset of the writable fields, but not none. */
export function validateProjectPatch(body) {
    const result = collectValidatedFields(body, PROJECT_FIELDS, [])
    if (result.error) return result
    if (Object.keys(result.values).length === 0) {
        return { error: "No writable fields provided" }
    }
    return result
}

/**
 * Validate a contact message. This route is reachable by anonymous visitors
 * through the Pages proxy, so it also carries a honeypot: `website` is a
 * hidden form field no human fills in.
 */
export function validateContact(body) {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        return { error: "request body must be a JSON object" }
    }
    if (typeof body.website === "string" && body.website.trim() !== "") {
        return { spam: true }
    }

    const name = textField(body.name, "name", { required: true })
    if (name.error) return { error: name.error }
    const email = textField(body.email, "email", { required: true })
    if (email.error) return { error: email.error }
    if (!EMAIL.test(email.value)) return { error: "email must be a valid address" }
    const message = textField(body.message, "message", { required: true })
    if (message.error) return { error: message.error }

    return { values: { name: name.value, email: email.value, message: message.value } }
}

/**
 * Validate a patch of the `/profile` content: any subset of the writable fields,
 * but not none. At the time of this writing there is no create — migration 005
 * seeds the single row, making every write an update.
 */
export function validateProfilePatch(body) {
    const result = collectValidatedFields(body, PROFILE_FIELDS, [])
    if (result.error) return result
    if (Object.keys(result.values).length === 0) {
        return { error: "No writable fields provided" }
    }
    return result
}

/**
 * Validate a patch of the `/site` content: any subset of the writable fields,
 * but not none. As with `/profile` there is no create — migration 006 seeds the
 * single row, making every write an update.
 */
export function validateSitePatch(body) {
    const result = collectValidatedFields(body, SITE_FIELDS, [])
    if (result.error) return result
    if (Object.keys(result.values).length === 0) {
        return { error: "No writable fields provided" }
    }
    return result
}

export function validateTechstackCreate(body) {
    const result = collectValidatedFields(body, TECHSTACK_FIELDS, ["name"])
    if (result.error) return result
    if (result.values.name === undefined) return { error: "`name` is required" }
    return result
}

 // Require an `id` in the body that matches the one in the route.
function separateMatchingId(body, routeId) {
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
        return { error: "request body must be a JSON object" }
    }

    const { id, ...fields } = body
    if (id === undefined || id === null) return { error: "id is required" }
    if (typeof id !== "string") return { error: "id must be a string" }
    if (id.trim() !== routeId) {
        return { error: "id in the body must match the id in the route" }
    }

    return { fields }
}

 // Validate a techstack patch against the id in the route.
 // The body must carry an `id`, and it must be the same one the route names.
export function validateTechstackPatch(body, routeId) {
    const { fields, error } = separateMatchingId(body, routeId)
    if (error) return { error }

    const result = collectValidatedFields(fields, TECHSTACK_FIELDS, [])
    if (result.error) return result
    if (Object.keys(result.values).length === 0) {
        return { error: "No writeable fields provided" }
    }
    return result
}

/**
 * Build a parameterised UPDATE from validated values. Column names come from
 * PROJECT_FIELDS keys, never from caller input, so this cannot be injected
 * through a field name; the values are bound as positional placeholders.
 *
 * `setToNow` names a column to set to now() alongside the caller's values — the
 * server-owned timestamp on `profile`. `returning` replaces the default `*` with
 * an explicit column list. Both are column names from this module, never from
 * input, and `setToNow` adds no parameter, so placeholder numbering is unchanged.
 */
export function buildUpdateStatement(table, values, idColumn, id, { setToNow, returning = "*" } = {}) {
    const columns = Object.keys(values)
    const assignments = columns.map((col, i) => `${col} = $${i + 1}`)
    if (setToNow) assignments.push(`${setToNow} = now()`)
    const params = [...columns.map((col) => values[col]), id]
    return {
        sql: `UPDATE ${table} SET ${assignments.join(", ")} ` +
            `WHERE ${idColumn} = $${params.length} RETURNING ${returning}`,
        params,
    }
}

 // Validate a techstack delete. Same id safeguard as a patch, for the same
 // reason: the delete is keyed on the ROUTE id, so a body naming a different
 // item would remove the routed one and answer as though it had worked.
 //
 // The empty field map is deliberate. collectValidatedFields rejects every key
 // it does not know, so `id` is the only thing a delete body may carry.
export function validateTechstackDelete(body, routeId) {
    const { fields, error } = separateMatchingId(body, routeId)
    if (error) return { error }

    const result = collectValidatedFields(fields, {}, [])
    if (result.error) return result
    return { values: {} }
}
