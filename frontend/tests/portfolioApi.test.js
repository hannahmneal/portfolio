// Tests for the UI's API client. The point of these is the retry policy on the
// read endpoints: the API sits on a free-tier instance behind a proxy that
// gives up on a cold start, so "try again in a moment" is the difference
// between a page with content and a page stuck on its fallback text.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import { getSite, getProfile } from '../src/servers/portfolioApi.js'

const ok = (payload) => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
})

const failure = (status, headers = {}) => new Response(
    JSON.stringify({ error: 'nope' }),
    { status, headers: { 'content-type': 'application/json', ...headers } }
)

/**
 * Run a client call to completion with the retry waits fast-forwarded.
 *
 * The client awaits a real `setTimeout` between attempts, so the timers have
 * to be driven while the promise is in flight rather than before or after it.
 * `advanceTimersByTimeAsync` yields to the microtask queue as it goes, which
 * lets each attempt's `fetch` settle and schedule the next wait.
 */
async function settle(promise) {
    const result = promise.then(
        (value) => ({ value }),
        (error) => ({ error }),
    )
    // Comfortably past the whole backoff schedule (2s + 6s + 12s).
    await vi.advanceTimersByTimeAsync(60_000)
    return result
}

beforeEach(() => {
    vi.useFakeTimers()
})

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('read endpoints', () => {
    test('a first-attempt success unwraps the envelope and does not retry', async () => {
        const fetchMock = vi.fn(async () => ok({ data: { status: 'up' } }))
        vi.stubGlobal('fetch', fetchMock)

        const { value } = await settle(getSite())

        expect(value).toEqual({ status: 'up' })
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    test('both readers call their own same-origin path', async () => {
        const fetchMock = vi.fn(async () => ok({ data: {} }))
        vi.stubGlobal('fetch', fetchMock)

        await settle(getSite())
        await settle(getProfile())

        expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
            '/api/portfolio/site',
            '/api/portfolio/profile',
        ])
    })

    // The deploy case: the proxy answers 502 while Render cold-starts, then the
    // instance comes up. Without the retry the visitor sees fallback text until
    // they reload by hand.
    test('a cold start recovers once the instance answers', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(failure(502))
            .mockResolvedValueOnce(failure(502))
            .mockResolvedValueOnce(ok({ data: { greeting: 'Hi' } }))
        vi.stubGlobal('fetch', fetchMock)

        const { value } = await settle(getProfile())

        expect(value).toEqual({ greeting: 'Hi' })
        expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    test('a timeout is retried like a 502', async () => {
        const fetchMock = vi.fn()
            .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
            .mockResolvedValueOnce(ok({ data: { greeting: 'Hi' } }))
        vi.stubGlobal('fetch', fetchMock)

        const { value } = await settle(getProfile())

        expect(value).toEqual({ greeting: 'Hi' })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('a 429 from the rate limiter is retried', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(failure(429))
            .mockResolvedValueOnce(ok({ data: { status: 'up' } }))
        vi.stubGlobal('fetch', fetchMock)

        const { value } = await settle(getSite())

        expect(value).toEqual({ status: 'up' })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    test('a Retry-After longer than the client will wait ends the attempts', async () => {
        const fetchMock = vi.fn(async () => failure(429, { 'retry-after': '900' }))
        vi.stubGlobal('fetch', fetchMock)

        const { error } = await settle(getSite())

        expect(error).toMatchObject({ message: 'HTTP 429' })
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    test('a short Retry-After is honoured and the call then succeeds', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(failure(429, { 'retry-after': '5' }))
            .mockResolvedValueOnce(ok({ data: { status: 'up' } }))
        vi.stubGlobal('fetch', fetchMock)

        const { value } = await settle(getSite())

        expect(value).toEqual({ status: 'up' })
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    // A considered answer from the API, not a stumble: retrying wastes the
    // visitor's time and the API's budget.
    for (const status of [400, 401, 403, 404, 500]) {
        test(`a ${status} is not retried`, async () => {
            const fetchMock = vi.fn(async () => failure(status))
            vi.stubGlobal('fetch', fetchMock)

            const { error } = await settle(getProfile())

            expect(error).toMatchObject({ message: `HTTP ${status}` })
            expect(fetchMock).toHaveBeenCalledTimes(1)
        })
    }

    test('a failure that never clears gives up after four attempts and throws', async () => {
        const fetchMock = vi.fn(async () => failure(502))
        vi.stubGlobal('fetch', fetchMock)

        const { error } = await settle(getSite())

        expect(error).toMatchObject({ message: 'HTTP 502' })
        expect(fetchMock).toHaveBeenCalledTimes(4)
    })

    test('the waits grow rather than hammering the instance that is still starting', async () => {
        const fetchMock = vi.fn(async () => failure(502))
        vi.stubGlobal('fetch', fetchMock)

        const promise = getSite().catch(() => {})

        await vi.advanceTimersByTimeAsync(0)
        expect(fetchMock).toHaveBeenCalledTimes(1)

        await vi.advanceTimersByTimeAsync(2000)
        expect(fetchMock).toHaveBeenCalledTimes(2)

        // Still inside the second wait.
        await vi.advanceTimersByTimeAsync(5999)
        expect(fetchMock).toHaveBeenCalledTimes(2)

        await vi.advanceTimersByTimeAsync(1)
        expect(fetchMock).toHaveBeenCalledTimes(3)

        await vi.advanceTimersByTimeAsync(12_000)
        expect(fetchMock).toHaveBeenCalledTimes(4)

        await promise
    })
})
