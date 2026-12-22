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
    assert.match(validateProjectPatch({}).error, /no writable fields/)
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
    assert.match(validateProfilePatch({}).error, /no writable fields/)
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

test('resume validates its own field types and URLs', () => {
    assert.deepEqual(
        validateProfilePatch({
            resume: { viewAsText: true, pdfUrl: 'https://x.test/r.pdf', text: ' hi ' },
        }).values.resume,
        { pdfUrl: 'https://x.test/r.pdf', text: 'hi', viewAsText: true }
    )
    assert.match(validateProfilePatch({ resume: { viewAsText: 'yes' } }).error, /must be a boolean/)
    // eslint-disable-next-line no-script-url
    assert.match(
        validateProfilePatch({ resume: { pdfUrl: 'javascript:alert(1)' } }).error,
        /http\(s\) URL/
    )
    assert.match(validateProfilePatch({ resume: [] }).error, /must be an object/)
})

test('contact links are labelled, http(s)-only and capped', () => {
    assert.deepEqual(
        validateProfilePatch({
            contact: { email: 'a@b.co', links: [{ label: 'GitHub', url: 'https://gh.test/h' }] },
        }).values.contact,
        { email: 'a@b.co', links: [{ label: 'GitHub', url: 'https://gh.test/h' }] }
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
    assert.match(validateSitePatch({}).error, /no writable fields/)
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
