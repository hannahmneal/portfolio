// Route-level auth tests.
//
// server.js calls requireApiKey() at module load, which throws if API_KEYS is
// unset. ESM imports are hoisted above any statement here, so the test keys
// cannot be assigned in this file; they are set in the `test` script in
// package.json instead.
//
// These tests deliberately never reach a successful database write: they assert
// the gate, the scope and the validation, all of which answer before any query
// runs. There is no test database in CI.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import app from '../server.js'

const WRITE_KEY = 'w'.repeat(40)
const READ_KEY = 'r'.repeat(40)
const BASE = '/portfolio'

test('GET /health is public and returns ok', async () => {
    const res = await request(app).get('/health')
    assert.equal(res.status, 200)
    assert.equal(res.body.status, 'ok')
})

test('GET projects without a key is rejected', async () => {
    const res = await request(app).get(`${BASE}/projects`)
    assert.equal(res.status, 401)
    assert.equal(res.body.error, 'Unauthorized')
})

test('a wrong key is rejected', async () => {
    const res = await request(app)
        .get(`${BASE}/projects`)
        .set('Authorization', `Bearer ${'z'.repeat(40)}`)
    assert.equal(res.status, 401)
})

test('x-api-key header is accepted as well as Bearer', async () => {
    const res = await request(app)
        .post(`${BASE}/contact`)
        .set('x-api-key', WRITE_KEY)
        .send({})
    assert.equal(res.status, 400)  // reached validation, so the key was accepted
})

test('the users route is gone, even for a valid key', async () => {
    const res = await request(app)
        .get(`${BASE}/users`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    assert.equal(res.status, 404)
})

test('unauthenticated callers cannot map which routes exist', async () => {
    const res = await request(app).get(`${BASE}/does-not-exist`)
    assert.equal(res.status, 401)
})

test('a key holder gets a truthful 404 on an unknown path', async () => {
    const res = await request(app)
        .get(`${BASE}/does-not-exist`)
        .set('Authorization', `Bearer ${WRITE_KEY}`)
    assert.equal(res.status, 404)
})

test('cross-origin browser requests get no allow-origin header', async () => {
    const res = await request(app)
        .get('/health')
        .set('Origin', 'https://redqueen.run')
    assert.equal(res.headers['access-control-allow-origin'], undefined)
})

test('the API does not answer on an /api-prefixed path', async () => {
    // The `api.` subdomain already carries that meaning; only the site-side
    // proxy path uses /api/. Both of these must miss.
    for (const path of ['/api/projects', '/api/portfolio/projects']) {
        const res = await request(app).get(path).set('Authorization', `Bearer ${WRITE_KEY}`)
        assert.equal(res.status, 404)
    }
})

// ---------------------------------------------------------------------------
// Scopes: the read-scoped key is the one the public Pages proxy holds, so it
// must not be able to write even if the proxy forwards a write.
// ---------------------------------------------------------------------------

test('a read-scoped key may read', async () => {
    const res = await request(app)
        .get(`${BASE}/projects`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    // 500 here means it got past auth and tried the (absent) database.
    assert.notEqual(res.status, 401)
    assert.notEqual(res.status, 403)
})

for (const [method, path] of [
    ['post', `${BASE}/projects`],
    ['patch', `${BASE}/projects/01KT2XWJ9G63F5JVNXQFEECYJJ`],
    ['post', `${BASE}/contact`],
    ['patch', `${BASE}/profile`],
    ['patch', `${BASE}/site`],
    ['post', `${BASE}/techstack`],
    ['patch', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`],
    ['delete', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`],
]) {
    test(`a read-scoped key cannot ${method.toUpperCase()} ${path}`, async () => {
        const res = await request(app)[method](path)
            .set('Authorization', `Bearer ${READ_KEY}`)
            .send({ title: 'x' })
        assert.equal(res.status, 403)
        assert.equal(res.body.error, 'Forbidden')
    })
}

// ---------------------------------------------------------------------------
// Write validation. All of these answer before any query runs.
// ---------------------------------------------------------------------------

const asWriter = (method, path) => request(app)[method](path)
    .set('Authorization', `Bearer ${WRITE_KEY}`)

test('POST projects requires a title', async () => {
    const res = await asWriter('post', `${BASE}/projects`).send({ description: 'x' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /title is required/)
})

test('POST projects rejects fields that are not writable', async () => {
    const res = await asWriter('post', `${BASE}/projects`)
        .send({ title: 'x', id: 'chosen-by-caller', created_at: '1999-01-01' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('POST projects rejects a javascript: url', async () => {
    const res = await asWriter('post', `${BASE}/projects`)
        // eslint-disable-next-line no-script-url
        .send({ title: 'x', url: 'javascript:alert(1)' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /http\(s\) URL/)
})

test('PATCH projects rejects an empty body', async () => {
    const res = await asWriter('patch', `${BASE}/projects/abc`).send({})
    assert.equal(res.status, 400)
    assert.match(res.body.error, /No writable fields provided/)
})

test('POST contact requires all three fields', async () => {
    const res = await asWriter('post', `${BASE}/contact`).send({ name: 'Hannah' })
    assert.equal(res.status, 400)
})

test('POST contact rejects a malformed email', async () => {
    const res = await asWriter('post', `${BASE}/contact`)
        .send({ name: 'A', email: 'not-an-email', message: 'hi' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /valid address/)
})

test('malformed JSON gets a JSON error, not an HTML stack trace', async () => {
    const res = await asWriter('post', `${BASE}/contact`)
        .set('Content-Type', 'application/json')
        .send('{"name": ')
    assert.equal(res.status, 400)
    assert.equal(res.body.error, 'Invalid JSON body')
})

test('an oversized body is rejected', async () => {
    const res = await asWriter('post', `${BASE}/projects`)
        .send({ title: 'x', description: 'y'.repeat(20_000) })
    assert.equal(res.status, 413)
})

test('a valid key sending bad bodies is not locked out as a credential guesser', async () => {
    // The auth-attempt limiter allows 20 failures per 15 minutes and is NOT
    // raised in the test environment, so 25 rejected-but-authenticated writes
    // prove that validation errors do not spend from that budget. They used
    // to: `skipSuccessfulRequests` treats every response >= 400 as a failure,
    // so a frontend sending a malformed body in a loop locked the real key out
    // of the entire API. This test fails with a 429 if that returns.
    for (let i = 0; i < 25; i++) {
        const res = await asWriter('patch', `${BASE}/projects/abc`).send({})
        assert.equal(res.status, 400, `request ${i + 1} should still be a validation error`)
    }
})

// ---------------------------------------------------------------------------
// /profile (issue #74). As above, these stop before any query runs — there is no
// test database in CI, so the success shape of GET/PATCH is not covered here.
// ---------------------------------------------------------------------------

test('GET profile without a key is rejected', async () => {
    const res = await request(app).get(`${BASE}/profile`)
    assert.equal(res.status, 401)
})

test('a read-scoped key may read profile', async () => {
    const res = await request(app)
        .get(`${BASE}/profile`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    // Past auth and into the (absent) database.
    assert.notEqual(res.status, 401)
    assert.notEqual(res.status, 403)
})

test('profile has no create route: the row is seeded by migration', async () => {
    const res = await asWriter('post', `${BASE}/profile`).send({ tagline: 'x' })
    assert.equal(res.status, 404)
})

test('PATCH profile rejects an empty body', async () => {
    const res = await asWriter('patch', `${BASE}/profile`).send({})
    assert.equal(res.status, 400)
    assert.match(res.body.error, /No writable fields provided/)
})

test('PATCH profile rejects the server-owned timestamp', async () => {
    const res = await asWriter('patch', `${BASE}/profile`)
        .send({ tagline: 'x', datetime_updated: '2099-01-01' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

// This used to be aimed at resume.pdfDownloadUrl. Migration 008 moved the PDF
// into the database and removed that field, but the risk it guarded is
// unchanged: contact links are the remaining caller-supplied URLs that the
// public site renders as anchors, so a stored javascript: URL would be XSS
// against every visitor.
test('PATCH profile rejects a javascript: URL on a contact link', async () => {
    const res = await asWriter('patch', `${BASE}/profile`)
        // eslint-disable-next-line no-script-url
        .send({ contact: { links: [{ label: 'x', url: 'javascript:alert(1)' }] } })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /http\(s\) URL/)
})

test('the resume PDF URL fields are no longer writable on profile', async () => {
    const res = await asWriter('patch', `${BASE}/profile`)
        .send({ resume: { pdfUrl: 'https://x.test/r.pdf' } })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field\(s\) in resume/)
})

test('about is a writable profile field', async () => {
    // Reaches the database, so this asserts only that validation let it past:
    // a 400 would mean the field was rejected, which is what is being guarded.
    const res = await asWriter('patch', `${BASE}/profile`).send({ about: 'x' })
    assert.notEqual(res.status, 400)
})

test('PATCH profile rejects a bad nested key before touching the database', async () => {
    const res = await asWriter('patch', `${BASE}/profile`).send({ contact: { linkz: [] } })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field\(s\) in contact/)
})

// ---------------------------------------------------------------------------
// /resume (issue #148). As above, these stop before any query runs: the upload
// is rejected on the body's own bytes and the scope check answers before the
// handler is reached, so none of them need a database.
// ---------------------------------------------------------------------------

test('the resume download is reachable with a read-scoped key', async () => {
    const res = await request(app)
        .get(`${BASE}/resume/download`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    // The Pages proxy holds a read key and this is the route it forwards, so a
    // 403 here would mean the public site cannot serve the resume at all.
    assert.notEqual(res.status, 403)
    assert.notEqual(res.status, 401)
})

test('a read-scoped key cannot upload or delete the resume', async () => {
    for (const method of ['post', 'delete']) {
        const res = await request(app)[method](`${BASE}/resume`)
            .set('Authorization', `Bearer ${READ_KEY}`)
        assert.equal(res.status, 403, `${method} should be write-scoped`)
    }
})

test('an upload that is not a PDF is refused on its bytes, not its header', async () => {
    const res = await asWriter('post', `${BASE}/resume`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.alloc(2048, 0x41))  // 'A' repeated: right size, wrong magic
    assert.equal(res.status, 400)
    assert.match(res.body.error, /%PDF-/)
})

test('a truncated upload is refused before it replaces the stored resume', async () => {
    const res = await asWriter('post', `${BASE}/resume`)
        .set('Content-Type', 'application/pdf')
        .send(Buffer.from('%PDF-1.7\n'))
    assert.equal(res.status, 400)
    assert.match(res.body.error, /too small/)
})

test('an upload that is not sent as application/pdf is refused', async () => {
    // express.raw only parses the declared type, so req.body stays unparsed
    // and the controller must not treat that as an empty-but-valid file.
    const res = await asWriter('post', `${BASE}/resume`).send({ filename: 'resume.pdf' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /sent as application\/pdf/)
})

// ---------------------------------------------------------------------------
// /site — the footer's content. Same caveat as /profile: these stop before any
// query runs, so the success shape of GET/PATCH is not covered here.
// ---------------------------------------------------------------------------

test('GET site without a key is rejected', async () => {
    const res = await request(app).get(`${BASE}/site`)
    assert.equal(res.status, 401)
})

test('a read-scoped key may read site', async () => {
    const res = await request(app)
        .get(`${BASE}/site`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    // Past auth and into the (absent) database.
    assert.notEqual(res.status, 401)
    assert.notEqual(res.status, 403)
})

test('site has no create route: the row is seeded by migration', async () => {
    const res = await asWriter('post', `${BASE}/site`).send({ status: 'x' })
    assert.equal(res.status, 404)
})

test('PATCH site rejects an empty body', async () => {
    const res = await asWriter('patch', `${BASE}/site`).send({})
    assert.equal(res.status, 400)
    assert.match(res.body.error, /No writable fields provided/)
})

test('PATCH site rejects the server-owned timestamp', async () => {
    const res = await asWriter('patch', `${BASE}/site`)
        .send({ status: 'online', datetime_updated: '2099-01-01' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('status and cheek moved off profile and are no longer writable there', async () => {
    for (const field of ['status', 'cheek']) {
        const res = await asWriter('patch', `${BASE}/profile`).send({ [field]: 'x' })
        assert.equal(res.status, 400, `${field} should no longer be a profile field`)
        assert.match(res.body.error, /unknown field/)
    }
})

// ---------------------------------------------------------------------------
// Techstack writes (issue #73). Like every test in this file these answer
// before a query runs, so they need no database.
// ---------------------------------------------------------------------------

test('POST techstack requires a name', async () => {
    const res = await asWriter('post', `${BASE}/techstack`).send({ summary: 'x' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /name/)
})

test('POST techstack rejects fields that are not writable', async () => {
    const res = await asWriter('post', `${BASE}/techstack`)
        .send({ name: 'ReactJS', id: 'chosen-by-caller', datetime_created: '1999-01-01' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('POST techstack rejects a javascript: link', async () => {
    const res = await asWriter('post', `${BASE}/techstack`)
        // eslint-disable-next-line no-script-url
        .send({ name: 'ReactJS', link: 'javascript:alert(1)' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /http\(s\) URL/)
})

test('POST techstack rejects a string where an array belongs', async () => {
    const res = await asWriter('post', `${BASE}/techstack`)
        .send({ name: 'ReactJS', employers: 'Acme' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /employers must be an array/)
})

test('GET techstack is reachable with a read-scoped key', async () => {
    const res = await request(app)
        .get(`${BASE}/techstack`)
        .set('Authorization', `Bearer ${READ_KEY}`)
    // 500 here means it got past auth and tried the (absent) database.
    assert.notEqual(res.status, 401)
    assert.notEqual(res.status, 403)
    assert.notEqual(res.status, 404)
})

test('PATCH techstack rejects an empty body', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/abc`).send({ id: 'abc' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /writ(e)?able fields/i)
})

test('PATCH techstack rejects fields that are not writable', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/abc`)
        .send({ id: 'abc', name: 'ReactJS', datetime_updated: '2099-01-01' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('PATCH techstack rejects a javascript: link', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/abc`)
        // eslint-disable-next-line no-script-url
        .send({ id: 'abc', link: 'javascript:alert(1)' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /http\(s\) URL/)
})

test('PATCH techstack/:id is routed, not swallowed by the 404 handler', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ id: '01KT2XWJ9G63F5JVNXQFEECYJJ', nope: 'x' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('PATCH techstack requires an id in the body', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ category: 'FRONTEND' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /id is required/)
})

test('PATCH techstack refuses a body id that differs from the route id', async () => {
    const res = await asWriter('patch', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ id: '01KT2XWJ9G63F5JVNXQFEECYJK', category: 'FRONTEND' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /must match/)
})

test('DELETE techstack requires an id in the body', async () => {
    const res = await asWriter('delete', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`).send({})
    assert.equal(res.status, 400)
    assert.match(res.body.error, /id is required/)
})

test('DELETE techstack refuses a body id that differs from the route id', async () => {
    const res = await asWriter('delete', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ id: '01KT2XWJ9G63F5JVNXQFEECYJK' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /must match/)
})

test('DELETE techstack refuses a body carrying anything but the id', async () => {
    const res = await asWriter('delete', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ id: '01KT2XWJ9G63F5JVNXQFEECYJJ', name: 'ReactJS' })
    assert.equal(res.status, 400)
    assert.match(res.body.error, /unknown field/)
})

test('DELETE techstack/:id is routed, not swallowed by the 404 handler', async () => {
    // A 400 can only come from deleteTechstackItem, so it proves the route
    // resolved without depending on a database being reachable.
    const res = await asWriter('delete', `${BASE}/techstack/01KT2XWJ9G63F5JVNXQFEECYJJ`)
        .send({ id: 'mismatched' })
    assert.equal(res.status, 400)
})
