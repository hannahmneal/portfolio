// Unit tests for validate.js — the field whitelisting that stands between a
// write route and the database.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    validateProjectCreate,
    validateProjectPatch,
    validateContact,
    validateProfilePatch,
    validateSitePatch,
    validateTechstackCreate,
    validateTechstackPatch,
    validateTechstackDelete,
    buildUpdateStatement,
} from '../validate.js'

test('a create keeps only whitelisted fields', () => {
    const { values } = validateProjectCreate({
        title: '  Portfolio  ',
        description: 'A site',
        url: 'https://example.com/x',
        tags: [' React ', '', 'Node'],
    })
    assert.deepEqual(values, {
        title: 'Portfolio',
        description: 'A site',
        url: 'https://example.com/x',
        tags: ['React', 'Node'],
    })
})

test('a create rejects attempts to set server-owned columns', () => {
    for (const body of [
        { title: 'x', id: 'mine' },
        { title: 'x', created_at: '1999-01-01' },
        { title: 'x', is_admin: true },
    ]) {
        assert.match(validateProjectCreate(body).error, /unknown field/)
    }
})

test('a create requires a non-blank title', () => {
    assert.match(validateProjectCreate({}).error, /title is required/)
    assert.match(validateProjectCreate({ title: '   ' }).error, /title is required/)
})

test('non-http urls are rejected', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd']) {
        assert.match(validateProjectCreate({ title: 'x', url }).error, /http\(s\) URL/)
    }
})

test('oversized text and tag lists are rejected', () => {
    assert.match(validateProjectCreate({ title: 'x'.repeat(201) }).error, /200 characters/)
    assert.match(
        validateProjectCreate({ title: 'x', tags: Array(21).fill('t') }).error,
        /20 entries/
    )
    assert.match(
        validateProjectCreate({ title: 'x', tags: ['t'.repeat(41)] }).error,
        /40 characters/
    )
})

test('wrong types are rejected rather than coerced', () => {
    assert.match(validateProjectCreate({ title: 42 }).error, /must be a string/)
    assert.match(validateProjectCreate({ title: 'x', tags: 'React' }).error, /must be an array/)
    assert.match(validateProjectCreate({ title: 'x', tags: [1] }).error, /only strings/)
    assert.match(validateProjectCreate([{ title: 'x' }]).error, /JSON object/)
})

test('a patch accepts a subset but not nothing', () => {
    assert.deepEqual(validateProjectPatch({ description: 'new' }).values, { description: 'new' })
    assert.match(validateProjectPatch({}).error, /No writable fields provided/)
})

test('contact requires all three fields and a plausible email', () => {
    assert.match(validateContact({ name: 'A' }).error, /email is required/)
    assert.match(
        validateContact({ name: 'A', email: 'nope', message: 'hi' }).error,
        /valid address/
    )
    assert.deepEqual(
        validateContact({ name: ' A ', email: 'a@b.co', message: ' hi ' }).values,
        { name: 'A', email: 'a@b.co', message: 'hi' }
    )
})

test('a filled honeypot field marks the submission as spam', () => {
    assert.equal(
        validateContact({ name: 'A', email: 'a@b.co', message: 'hi', website: 'http://spam' }).spam,
        true
    )
    // An empty honeypot is what a real browser sends.
    assert.ok(validateContact({ name: 'A', email: 'a@b.co', message: 'hi', website: '' }).values)
})

test('buildUpdateStatement parameterises values and takes columns from code only', () => {
    const { sql, params } = buildUpdateStatement('projects', { title: 'T', url: null }, 'id', 'abc')
    assert.equal(sql, 'UPDATE projects SET title = $1, url = $2 WHERE id = $3 RETURNING *')
    assert.deepEqual(params, ['T', null, 'abc'])
})

test('buildUpdateStatement sets a timestamp without shifting placeholder numbers', () => {
    // The regression this guards: `setToNow` appending an assignment made it
    // tempting to derive the id placeholder from assignments.length, which
    // would then point at $3 while the id is still bound to $2.
    const { sql, params } = buildUpdateStatement(
        'portfolio.profile', { tagline: 'T' }, 'id', 'profile',
        { setToNow: 'updated_at', returning: 'tagline, updated_at' }
    )
    assert.equal(
        sql,
        'UPDATE portfolio.profile SET tagline = $1, updated_at = now() ' +
        "WHERE id = $2 RETURNING tagline, updated_at"
    )
    assert.deepEqual(params, ['T', 'profile'])
})

// ---------------------------------------------------------------------------
// /profile content (issue #74)
// ---------------------------------------------------------------------------

test('a profile patch keeps whitelisted scalars and trims them', () => {
    assert.deepEqual(
        validateProfilePatch({ tagline: '  Full-stack  ', greeting: '  Hi  ' }).values,
        { tagline: 'Full-stack', greeting: 'Hi' }
    )
    assert.match(validateProfilePatch({}).error, /No writable fields provided/)
})

test('a profile patch cannot set the server-owned timestamp or the row id', () => {
    // datetime_updated is in issue #74's request body, deliberately not honoured:
    // a caller that could set it could claim the page was refreshed when it
    // was not, which is the only thing the field tells a visitor.
    assert.match(validateProfilePatch({ datetime_updated: '2026-01-01' }).error, /unknown field/)
    assert.match(validateProfilePatch({ id: 'other' }).error, /unknown field/)
    assert.match(validateProfilePatch({ updated_at: 'now' }).error, /unknown field/)
})

test('a typo inside a nested object is an error, not a silently dropped key', () => {
    assert.match(
        validateProfilePatch({ resume: { viewAsTxt: true } }).error,
        /unknown field\(s\) in resume: viewAsTxt/
    )
    assert.match(
        validateProfilePatch({ contact: { emial: 'a@b.co' } }).error,
        /unknown field\(s\) in contact: emial/
    )
})

test('resume validates its own field types', () => {
    assert.deepEqual(
        validateProfilePatch({ resume: { viewAsText: true, text: ' hi ' } }).values.resume,
        { text: 'hi', viewAsText: true }
    )
    assert.match(validateProfilePatch({ resume: { viewAsText: 'yes' } }).error, /must be a boolean/)
    assert.match(validateProfilePatch({ resume: [] }).error, /must be an object/)
})

// Migration 008 moved the PDF into portfolio.resume_file, so the only route to
// it is one this API serves. A writable URL beside it would be a second answer
// to "where is the resume", free to disagree with the first — and, being a URL
// rendered as a link on a public page, free to be a javascript: payload too.
test('the resume PDF URL fields are gone and are rejected, not ignored', () => {
    for (const field of ['pdfUrl', 'pdfDownloadUrl']) {
        assert.match(
            validateProfilePatch({ resume: { [field]: 'https://x.test/r.pdf' } }).error,
            new RegExp(`unknown field\\(s\\) in resume: ${field}`)
        )
    }
})

test('contact links are labelled, http(s)-only and capped', () => {
    assert.deepEqual(
        validateProfilePatch({
            contact: { email: 'a@b.co', links: [{ label: 'GitHub', url: 'https://gh.test/h' }] },
        }).values.contact,
        {
            email: 'a@b.co',
            // A link with no `display` is one you meant to publish: the flag
            // exists to take a link down, not to put one up.
            links: [{ label: 'GitHub', url: 'https://gh.test/h', icon: null, display: true }],
        }
    )
    // A stored javascript: URL would render as a link on the public site.
    assert.match(
        // eslint-disable-next-line no-script-url
        validateProfilePatch({ contact: { links: [{ label: 'x', url: 'javascript:alert(1)' }] } }).error,
        /contact\.links\[0\].*http\(s\) URL/
    )
    assert.match(
        validateProfilePatch({ contact: { links: [{ url: 'https://x.test' }] } }).error,
        /contact\.links\[0\].*linkLabel is required/
    )
    assert.match(
        validateProfilePatch({ contact: { links: [{ label: 'x' }] } }).error,
        /contact\.links\[0\].*url is required/
    )
    assert.match(
        validateProfilePatch({
            contact: { links: Array.from({ length: 26 }, () => ({ label: 'x', url: 'https://x.test' })) },
        }).error,
        /25 entries or fewer/
    )
    assert.match(validateProfilePatch({ contact: { links: {} } }).error, /must be an array/)
})

test('an empty contact email clears the address rather than storing ""', () => {
    assert.deepEqual(validateProfilePatch({ contact: { email: '  ' } }).values.contact, { email: null })
    assert.match(validateProfilePatch({ contact: { email: 'nope' } }).error, /valid address/)
})

test('a nested object replaces the stored one wholesale', () => {
    // Documented PATCH semantics: not a deep merge. Deep-merging would leave
    // a caller no way to remove a key.
    assert.deepEqual(validateProfilePatch({ resume: {} }).values, { resume: {} })
})

test('each main scalar has a length limit', () => {
    for (const [field, limit] of [
        ['banner', 200], ['tagline', 300], ['greeting', 200],
        ['summary', 5000],
    ]) {
        assert.ok(validateProfilePatch({ [field]: 'x'.repeat(limit) }).values, `${field} at limit`)
        assert.match(
            validateProfilePatch({ [field]: 'x'.repeat(limit + 1) }).error,
            new RegExp(`${field} must be ${limit} characters or fewer`)
        )
    }
})

// ---------------------------------------------------------------------------
// /site content (migration 006). `status` and `cheek` are validated here now,
// not as part of a profile patch.
// ---------------------------------------------------------------------------

test('a site patch keeps whitelisted scalars and trims them', () => {
    assert.deepEqual(
        validateSitePatch({ status: '  Online & sleepy  ' }).values,
        { status: 'Online & sleepy' }
    )
    assert.match(validateSitePatch({}).error, /No writable fields provided/)
})

test('a site patch cannot set the server-owned timestamp or the row id', () => {
    for (const body of [{ datetime_updated: '2099-01-01' }, { updated_at: 'now' }, { id: 'other' }]) {
        assert.match(validateSitePatch(body).error, /unknown field/)
    }
})

test('each site scalar has a length limit', () => {
    for (const [field, limit] of [['status', 100], ['cheek', 200]]) {
        assert.ok(validateSitePatch({ [field]: 'x'.repeat(limit) }).values, `${field} at limit`)
        assert.match(
            validateSitePatch({ [field]: 'x'.repeat(limit + 1) }).error,
            new RegExp(`${field} must be ${limit} characters or fewer`)
        )
    }
})

test('a site patch rejects profile fields', () => {
    assert.match(validateSitePatch({ tagline: 'x' }).error, /unknown field/)
})

// ---------------------------------------------------------------------------
// Techstack creates (issue #73). A collection, so unlike profile and site
// these go through a create as well as a patch.
// ---------------------------------------------------------------------------

test('a techstack create keeps only whitelisted fields and trims them', () => {
    const { values } = validateTechstackCreate({
        name: '  ReactJS  ',
        summary: ' A UI library ',
        link: 'https://react.dev',
        category: ' FRONTEND ',
        icon: ' react ',
        employers: [' Acme ', '', 'Globex'],
        projects: ['  Portfolio  '],
    })
    assert.deepEqual(values, {
        name: 'ReactJS',
        summary: 'A UI library',
        link: 'https://react.dev/',
        category: 'FRONTEND',
        icon: 'react',
        // Blank entries are dropped rather than stored as empty strings.
        employers: ['Acme', 'Globex'],
        projects: ['Portfolio'],
    })
})

test('a techstack create requires a non-blank name', () => {
    assert.match(validateTechstackCreate({}).error, /name/)
    assert.match(validateTechstackCreate({ name: '   ' }).error, /name/)
    assert.match(validateTechstackCreate({ summary: 'no name' }).error, /name/)
})

test('a techstack create rejects server-owned columns', () => {
    for (const body of [
        { name: 'x', id: 'chosen-by-caller' },
        { name: 'x', created_at: '1999-01-01' },
        { name: 'x', updated_at: 'now' },
        { name: 'x', datetime_created: '1999-01-01' },
        { name: 'x', datetime_updated: '1999-01-01' },
    ]) {
        assert.match(validateTechstackCreate(body).error, /unknown field/)
    }
})

test('a techstack create rejects a non-http link', () => {
    // `link` is rendered as an anchor on the public site, so a stored
    // `javascript:` URL would be an XSS vector against visitors.
    for (const link of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd']) {
        // eslint-disable-next-line no-script-url
        const { error } = validateTechstackCreate({ name: 'x', link })
        assert.match(error, /http\(s\) URL/, link)
    }
})

test('an empty link clears the field rather than storing ""', () => {
    // The column is nullable, and a `<a href="">` points at the current page.
    const { values } = validateTechstackCreate({ name: 'x', link: '' })
    assert.equal(values.link, null)
})

test('a field the caller omits is absent from values, not null', () => {
    // The skip contract: an omitted field must not reach the INSERT at all,
    // so the column keeps its default instead of being written as NULL.
    const { values } = validateTechstackCreate({ name: 'ReactJS' })
    assert.deepEqual(Object.keys(values), ['name'])
    assert.ok(!('category' in values))
})

test('each techstack scalar has a length limit', () => {
    for (const [field, limit] of [
        ['name', 100],
        ['summary', 5000],
        ['category', 40],
        ['icon', 100],
    ]) {
        const atLimit = validateTechstackCreate({ name: 'x', [field]: 'y'.repeat(limit) })
        assert.ok(atLimit.values, `${field} at limit should pass`)

        const overLimit = validateTechstackCreate({ name: 'x', [field]: 'y'.repeat(limit + 1) })
        assert.match(overLimit.error, /characters or fewer/, `${field} over limit`)
    }
})

test('the array fields cap how many entries they hold', () => {
    for (const [field, limit] of [['employers', 10], ['projects', 25]]) {
        const atLimit = validateTechstackCreate({ name: 'x', [field]: Array(limit).fill('a') })
        assert.ok(atLimit.values, `${field} at limit should pass`)

        const overLimit = validateTechstackCreate({ name: 'x', [field]: Array(limit + 1).fill('a') })
        assert.match(overLimit.error, /entries or fewer/, `${field} over limit`)
    }
})

test('the array fields cap the length of a single entry', () => {
    for (const field of ['employers', 'projects']) {
        const { error } = validateTechstackCreate({ name: 'x', [field]: ['y'.repeat(101)] })
        assert.match(error, /characters or fewer/, field)
    }
})

test('an array field rejects a non-array, and names itself when it does', () => {
    for (const field of ['employers', 'projects']) {
        const { error } = validateTechstackCreate({ name: 'x', [field]: 'Acme' })
        assert.match(error, /must be an array of strings/, field)
        // The message has to name the offending field, or a caller sending
        // both arrays cannot tell which one it got wrong.
        assert.match(error, new RegExp(field), `message should name ${field}`)
    }
})

test('an array field rejects non-string entries', () => {
    for (const entries of [[1], [{ name: 'Acme' }], [null], [['nested']]]) {
        const { error } = validateTechstackCreate({ name: 'x', employers: entries })
        assert.match(error, /strings/)
    }
})

// Every patch carries the route's id in its body, so these tests vary only the fields under test.
const PATCH_ID = '01KT2XWJ9G63F5JVNXQFEECYJJ'
const patchOf = (fields) => validateTechstackPatch({ id: PATCH_ID, ...fields }, PATCH_ID)

test('a techstack patch accepts any subset of the writable fields', () => {
    assert.deepEqual(patchOf({ category: 'BACKEND' }).values, { category: 'BACKEND' })
    assert.deepEqual(patchOf({ employers: ['Acme'] }).values, { employers: ['Acme'] })
    assert.ok(patchOf({ name: 'React' }).values)
})

test('a techstack patch rejects an empty body', () => {
    for (const body of [{}, { employers: undefined }]) {
        assert.match(patchOf(body).error, /writ(e)?able fields/i)
    }
})

test('a techstack patch cannot set server-owned columns', () => {
    for (const body of [
        { created_at: 'now' },
        { updated_at: 'now' },
        { datetime_created: '1999-01-01' },
        { datetime_updated: '1999-01-01' },
    ]) {
        assert.match(patchOf(body).error, /unknown field/)
    }
})

test('a techstack patch enforces the same field rules as a create', () => {
    // eslint-disable-next-line no-script-url
    assert.match(patchOf({ link: 'javascript:alert(1)' }).error, /http\(s\) URL/)
    assert.match(patchOf({ employers: 'Acme' }).error, /employers must be an array/)
    assert.match(patchOf({ category: 'y'.repeat(41) }).error, /characters or fewer/)
    assert.match(patchOf({ projects: Array(26).fill('a') }).error, /entries or fewer/)
})

test('a techstack patch clears a link with an empty string', () => {
    assert.equal(patchOf({ link: '' }).values.link, null)
})

// ---------------------------------------------------------------------------
// The body/route id safeguard on PATCH.
// ---------------------------------------------------------------------------

test('a techstack patch requires an id in the body', () => {
    for (const body of [{ name: 'React' }, { id: undefined, name: 'React' }, { id: null }]) {
        assert.match(validateTechstackPatch(body, PATCH_ID).error, /id is required/)
    }
})

test('a techstack patch rejects an id that is not a string', () => {
    for (const id of [1, true, ['x'], { id: 'x' }]) {
        assert.match(validateTechstackPatch({ id, name: 'React' }, PATCH_ID).error, /id must be a string/)
    }
})

test('a techstack patch rejects a body id that differs from the route id', () => {
    const other = '01KT2XWJ9G63F5JVNXQFEECYJK'
    const { error } = validateTechstackPatch({ id: other, name: 'React' }, PATCH_ID)
    assert.match(error, /must match/)
})

test('the id comparison is exact, not case-folded', () => {
    const { error } = validateTechstackPatch(
        { id: PATCH_ID.toLowerCase(), name: 'React' },
        PATCH_ID
    )
    assert.match(error, /must match/)
})

test('a matching id is accepted but never becomes a writable value', () => {
    const { values, error } = validateTechstackPatch({ id: PATCH_ID, name: 'React' }, PATCH_ID)
    assert.equal(error, undefined)
    assert.deepEqual(values, { name: 'React' })
    assert.ok(!('id' in values))
})

test('an id on its own is not enough to patch', () => {
    assert.match(validateTechstackPatch({ id: PATCH_ID }, PATCH_ID).error, /writ(e)?able fields/i)
})

test('a techstack patch rejects a body that is not a JSON object', () => {
    for (const body of [null, 'string', 42, ['array']]) {
        assert.match(validateTechstackPatch(body, PATCH_ID).error, /must be a JSON object/)
    }
})

// ---------------------------------------------------------------------------
// Deletes. The id safeguard is shared with PATCH, so these assert it is wired
// up here too rather than re-proving every branch of it.
// ---------------------------------------------------------------------------

test('a techstack delete accepts a body carrying only the matching id', () => {
    const { values, error } = validateTechstackDelete({ id: PATCH_ID }, PATCH_ID)
    assert.equal(error, undefined)
    assert.deepEqual(values, {})
})

test('a techstack delete applies the same id safeguard as a patch', () => {
    const cases = [
        [{}, /id is required/],
        [{ id: null }, /id is required/],
        [{ id: 42 }, /id must be a string/],
        [{ id: '01KT2XWJ9G63F5JVNXQFEECYJK' }, /must match/],
        [{ id: PATCH_ID.toLowerCase() }, /must match/],
        [null, /must be a JSON object/],
        [['array'], /must be a JSON object/],
    ]
    for (const [body, expected] of cases) {
        assert.match(validateTechstackDelete(body, PATCH_ID).error, expected, JSON.stringify(body))
    }
})

test('a techstack delete rejects any field other than the id', () => {
    // A body carrying fields means the caller thinks DELETE updates something.
    // Obeying it would delete the row and look like it had worked.
    for (const body of [
        { id: PATCH_ID, name: 'ReactJS' },
        { id: PATCH_ID, category: 'FRONTEND' },
        { id: PATCH_ID, employers: [] },
    ]) {
        assert.match(validateTechstackDelete(body, PATCH_ID).error, /unknown field/)
    }
})
