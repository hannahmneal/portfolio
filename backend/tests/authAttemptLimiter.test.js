// Regression tests for the unauthenticated-attempt limiter.
//
// The limiter exists to make guessing a 32-byte key pointless, so it must
// count a credential failure and nothing else. The case that bit us in
// production was the "nothing else": express-rate-limit counts a hit on the
// way in and hands it back afterwards, and with `skipSuccessfulRequests`
// alone it only listens for the response's "finish" event. A request whose
// connection dies before any response is written never finishes, so it kept
// its hit for the whole fifteen-minute window.
//
// That is every request that piles up while Render cold-starts the free-tier
// instance after a deploy, each one dropped by the Pages proxy's timeout.
// Twenty of them and a visitor got 429 on /profile and /site with a warm API
// and a perfectly good key.
//
// So these tests pull in both directions at once: an abandoned request must
// cost nothing, and a 401 must still cost exactly one. The obvious one-line
// fix — adding `skipFailedRequests` — passes the first half and fails the
// second, because it shares `requestWasSuccessful` and refunds the credential
// failures too.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import express from 'express'
import { createAuthAttemptLimiter } from '../server.js'

const LIMIT = 2

/**
 * An app shaped like the real one: the limiter in front, then a gate that
 * answers 401, plus the two outcomes worth distinguishing — a request that
 * never gets a response, and one that succeeds.
 */
function buildApp() {
    const app = express()
    app.set('trust proxy', true)
    app.use(createAuthAttemptLimiter(LIMIT))
    // Holds the connection open and never answers, like the instance that is
    // still starting up.
    app.get('/hang', () => {})
    app.get('/ok', (_req, res) => res.json({ status: 'ok' }))
    app.get('/unauthorized', (_req, res) => res.status(401).json({ error: 'Unauthorized' }))
    app.get('/forbidden', (_req, res) => res.status(403).json({ error: 'Forbidden' }))
    app.get('/not-found', (_req, res) => res.status(404).json({ error: 'Not found' }))
    return app
}

async function listen() {
    const server = http.createServer(buildApp())
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    return {
        port,
        close: () => new Promise((resolve) => {
            // The /hang route leaves sockets open with no response coming, and
            // `close` on its own waits for every one of them.
            server.closeAllConnections()
            server.close(resolve)
        }),
    }
}

// A connection per request. Node's global agent keeps sockets alive and
// hands them back out, and a pooled socket is already connected — which would
// leave `abortMidFlight` waiting for a "connect" event that never comes again.
const CONNECTION = { host: '127.0.0.1', method: 'GET', agent: false }

/** GET a path and resolve with its status. */
function get(port, path) {
    return new Promise((resolve, reject) => {
        const req = http.request({ ...CONNECTION, port, path }, (res) => {
            res.resume()
            res.on('end', () => resolve(res.statusCode))
        })
        req.on('error', reject)
        req.end()
    })
}

/**
 * Start a request and destroy its socket before a response arrives — what the
 * Pages proxy's AbortSignal does to a request waiting on a cold start.
 *
 * Resolves once the server has seen the socket close, so the limiter's
 * bookkeeping has run by the time the next assertion is made.
 */
function abortMidFlight(port, path) {
    return new Promise((resolve, reject) => {
        const req = http.request({ ...CONNECTION, port, path })
        // The server answers nothing, so there is no response event to wait
        // for: give the request a moment to reach the server, then pull the
        // connection out from under it.
        setTimeout(() => req.destroy(), 50)
        // `destroy()` with no error emits "close" and not always "error", so
        // "close" is the one ending both paths reach. The short wait after it
        // gives the server's own socket the chance to see the hang-up and run
        // the limiter's bookkeeping.
        req.on('error', () => {})
        req.on('close', () => setTimeout(resolve, 50))
        req.on('response', () => reject(new Error('/hang answered; it must not')))
        req.end()
    })
}

test('an aborted request does not spend any of the attempt budget', async () => {
    const { port, close } = await listen()
    try {
        // Three is already past the budget. Before the fix, the third of these
        // alone was enough to lock the caller out.
        for (let i = 0; i < LIMIT + 1; i++) {
            await abortMidFlight(port, '/hang')
        }

        assert.equal(
            await get(port, '/unauthorized'),
            401,
            'aborted requests kept their hits; the caller is locked out with a valid key'
        )
    } finally {
        await close()
    }
})

test('a credential failure is still counted and the budget still runs out', async () => {
    const { port, close } = await listen()
    try {
        assert.equal(await get(port, '/unauthorized'), 401)
        assert.equal(await get(port, '/forbidden'), 403)
        assert.equal(await get(port, '/unauthorized'), 429, 'the limiter stopped counting 401s')
    } finally {
        await close()
    }
})

test('successful requests are never counted', async () => {
    const { port, close } = await listen()
    try {
        for (let i = 0; i < LIMIT * 5; i++) {
            assert.equal(await get(port, '/ok'), 200)
        }
        assert.equal(await get(port, '/ok'), 200)
    } finally {
        await close()
    }
})

// A 404 means the key was accepted and the path was wrong. Counting it would
// let a typo in the proxy's allowlist lock the proxy out of the whole API.
test('a 404 is not a credential failure', async () => {
    const { port, close } = await listen()
    try {
        for (let i = 0; i < LIMIT * 3; i++) {
            assert.equal(await get(port, '/not-found'), 404)
        }
    } finally {
        await close()
    }
})

test('aborted requests mixed with real failures spend only the real ones', async () => {
    const { port, close } = await listen()
    try {
        // No more aborts once the budget is spent: past that point the
        // limiter answers /hang with its own 429 instead of hanging.
        await abortMidFlight(port, '/hang')
        assert.equal(await get(port, '/unauthorized'), 401)
        await abortMidFlight(port, '/hang')
        assert.equal(await get(port, '/unauthorized'), 401)
        // Two credential failures is the whole budget, aborts or no aborts.
        assert.equal(await get(port, '/unauthorized'), 429)
    } finally {
        await close()
    }
})
