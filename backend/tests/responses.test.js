// Unit tests for responses.js — the response shape every controller answers through.
//
// These pin the shape itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    respond, fail, ok, created, collection, badRequest, notFound, serverError,
} from '../responses.js'

// Minimal stand-in for an Express response: records what was sent.
function fakeRes() {
    const sent = { statusCode: null, body: null }
    return {
        sent,
        status(code) { sent.statusCode = code; return this },
        json(body) { sent.body = body; return this },
    }
}

const send = (fn, ...args) => {
    const res = fakeRes()
    fn(res, ...args)
    return res.sent
}

test('respond builds a success response body at any 2xx status', () => {
    assert.deepEqual(send(respond, 202, { id: 'job' }, 'Queued'), {
        statusCode: 202,
        body: { data: { id: 'job' }, message: 'Queued', statusCode: 202 },
    })
})

test('fail builds a bare error at any 4xx/5xx status', () => {
    assert.deepEqual(send(fail, 403, 'Forbidden'), {
        statusCode: 403,
        body: { error: 'Forbidden' },
    })
})

test('every wrapper emits exactly the core shape, no extra or missing keys', () => {
    // Catches a wrapper that goes back to building its own literal: a stray
    // `success: true` or a dropped `message` shows up here rather than in the
    // frontend months later.
    const SUCCESS_KEYS = ['data', 'message', 'statusCode']
    for (const [label, sent] of [
        ['ok', send(ok, {})],
        ['created', send(created, {})],
        ['collection', send(collection, [])],
    ]) {
        const expected = label === 'collection'
            ? [...SUCCESS_KEYS, 'count'].sort()
            : [...SUCCESS_KEYS].sort()
        assert.deepEqual(Object.keys(sent.body).sort(), expected, `${label} shape`)
        assert.equal(sent.body.statusCode, sent.statusCode, `${label} body agrees with header`)
    }
    for (const [label, sent] of [
        ['badRequest', send(badRequest, 'e')],
        ['notFound', send(notFound)],
        ['serverError', send(serverError, 'e')],
    ]) {
        assert.deepEqual(Object.keys(sent.body), ['error'], `${label} shape`)
    }
})

test('respond refuses an error status, which would hide the failure', () => {
    // The bug this prevents: a 404 sent through the success path arrives as
    // { data: null, message: "Not found" } with no `error` key, so a frontend
    // checking `if (body.error)` renders a failure as empty content.
    for (const bad of [404, 500, 199, 300, 'x', null, 200.5]) {
        assert.throws(() => send(respond, bad, null, 'nope'), { name: 'TypeError' },
            `respond(${bad}) should throw`)
    }
})

test('fail refuses a success status', () => {
    for (const bad of [200, 201, 302, 399, 600, undefined]) {
        assert.throws(() => send(fail, bad, 'nope'), { name: 'TypeError' },
            `fail(${bad}) should throw`)
    }
})

test('extra fields cannot contradict the HTTP status they are sent with', () => {
    const { statusCode, body } = send(respond, 201, { id: 'x' }, 'Created', { statusCode: 200 })
    assert.equal(statusCode, 201)
    assert.equal(body.statusCode, 201, 'the body must agree with the header')
})

test('ok nests content under data and states the status in the body', () => {
    assert.deepEqual(send(ok, { tagline: 'T' }), {
        statusCode: 200,
        body: { data: { tagline: 'T' }, message: 'OK', statusCode: 200 },
    })
})

test('the content keeps its own status field, unshadowed by the HTTP status', () => {
    // The reason `data` is nested at all: /profile has a `status` of its own.
    const { body } = send(ok, { status: 'Online & sleepy' })
    assert.equal(body.data.status, 'Online & sleepy')
    assert.equal(body.statusCode, 200)
})

test('created returns 201', () => {
    const { statusCode, body } = send(created, { id: 'x' })
    assert.equal(statusCode, 201)
    assert.equal(body.statusCode, 201)
    assert.equal(body.message, 'Created')
})

test('collection reports the count of what it returned', () => {
    const { body } = send(collection, [{ id: 'a' }, { id: 'b' }])
    assert.deepEqual(body.data, [{ id: 'a' }, { id: 'b' }])
    assert.equal(body.count, 2)
    assert.equal(send(collection, []).body.count, 0)
})

test('a caller-supplied message replaces the default', () => {
    assert.equal(send(ok, {}, 'Updated').body.message, 'Updated')
})

test('failures are bare { error } with no response body', () => {
    for (const [fn, code] of [[badRequest, 400], [notFound, 404], [serverError, 500]]) {
        const { statusCode, body } = send(fn, 'nope')
        assert.equal(statusCode, code)
        assert.deepEqual(body, { error: 'nope' }, `${code} should carry only error`)
        assert.equal(body.data, undefined)
    }
})

test('notFound has a default message so routes need not invent one', () => {
    assert.deepEqual(send(notFound).body, { error: 'Not found' })
})

test('serverError logs the cause but never returns it', () => {
    const original = console.error
    const logged = []
    console.error = (...args) => logged.push(args)
    try {
        // A driver error can name columns, constraints and the host; the client
        // gets the sentence we chose and nothing else.
        const { body } = send(serverError, 'Failed to update profile content',
            new Error('column "secret_notes" does not exist'))
        assert.deepEqual(body, { error: 'Failed to update profile content' })
        assert.equal(logged.length, 1)
        assert.match(String(logged[0][1]), /secret_notes/)
    } finally {
        console.error = original
    }
})
