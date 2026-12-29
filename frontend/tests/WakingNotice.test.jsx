// The API sleeps when nobody visits. These tests are about one promise to the
// visitor: the notice appears only when there is genuinely a wait, and it
// leaves the moment there is not.
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ThemeProvider } from '@mui/material/styles'
import { createAppTheme } from '../src/theme/createAppTheme'
import WakingNotice from '../src/components/WakingNotice'
import { getSite, getApiStatus, subscribeToApiStatus } from '../src/servers/portfolioApi.js'

const ok = (payload) => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' },
})

const failure = (status) => new Response(
    JSON.stringify({ error: 'nope' }),
    { status, headers: { 'content-type': 'application/json' } }
)

/** A fetch that does not answer until the test says so. */
function deferredFetch() {
    let release
    const pending = new Promise((resolve) => { release = resolve })
    return { fetchMock: vi.fn(() => pending), release }
}

const mount = () => render(
    <ThemeProvider theme={createAppTheme('light')}>
        <WakingNotice />
    </ThemeProvider>
)

const notice = () => screen.queryByTestId('waking-notice')

beforeEach(() => {
    vi.useFakeTimers()
})

afterEach(async () => {
    // Leave the module-level status clean for the next test: a leaked
    // "waking" would make a later assertion pass for the wrong reason.
    await act(async () => { await vi.runAllTimersAsync() })
    expect(getApiStatus()).toBe('idle')
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

describe('WakingNotice', () => {
    test('nothing is on the screen while the API is answering normally', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ok({ data: {} })))
        mount()

        expect(notice()).not.toBeInTheDocument()

        await act(async () => { await getSite() })

        expect(notice()).not.toBeInTheDocument()
    })

    test('a read that drags on past the threshold brings the notice up', async () => {
        const { fetchMock, release } = deferredFetch()
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const call = getSite()

        // Still inside the threshold: a fast answer must not make this flash
        // up and straight back off again.
        await act(async () => { await vi.advanceTimersByTimeAsync(2499) })
        expect(notice()).not.toBeInTheDocument()

        await act(async () => { await vi.advanceTimersByTimeAsync(1) })
        expect(notice()).toBeInTheDocument()
        expect(screen.getByText(/waking the server up/i)).toBeInTheDocument()

        await act(async () => {
            release(ok({ data: {} }))
            await call
        })
        expect(notice()).not.toBeInTheDocument()
    })

    test('a retryable failure brings it up without waiting out the threshold', async () => {
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(failure(502))
            .mockResolvedValueOnce(ok({ data: {} }))
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const call = getSite()
        // Long enough for the first attempt to come back, far short of the
        // 2500ms threshold.
        await act(async () => { await vi.advanceTimersByTimeAsync(50) })

        expect(notice()).toBeInTheDocument()

        await act(async () => { await vi.advanceTimersByTimeAsync(5000); await call })
        expect(notice()).not.toBeInTheDocument()
    })

    test('a read that fails for good still takes the notice away', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => failure(502)))
        mount()

        const call = getSite().catch(() => {})
        await act(async () => { await vi.advanceTimersByTimeAsync(50) })
        expect(notice()).toBeInTheDocument()

        await act(async () => { await vi.advanceTimersByTimeAsync(60_000); await call })
        expect(notice()).not.toBeInTheDocument()
    })

    test('the notice stays while any one read is still waiting', async () => {
        const slow = deferredFetch()
        const fetchMock = vi.fn()
            .mockImplementationOnce(async () => ok({ data: {} }))
            .mockImplementationOnce(slow.fetchMock)
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const quick = getSite()
        const dragging = getSite()

        await act(async () => { await vi.advanceTimersByTimeAsync(2600); await quick })
        expect(notice()).toBeInTheDocument()

        await act(async () => {
            slow.release(ok({ data: {} }))
            await dragging
        })
        expect(notice()).not.toBeInTheDocument()
    })

    test('it announces itself politely rather than interrupting', async () => {
        const { fetchMock, release } = deferredFetch()
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const call = getSite()
        await act(async () => { await vi.advanceTimersByTimeAsync(2500) })

        const el = notice()
        expect(el).toHaveAttribute('role', 'status')
        expect(el).toHaveAttribute('aria-live', 'polite')

        await act(async () => { release(ok({ data: {} })); await call })
    })

    // The notice covers the page rather than sitting beside it, so these two
    // are load-bearing: a visitor must not be able to click a link they can
    // no longer read.
    test('it covers the viewport and centres itself in it', async () => {
        const { fetchMock, release } = deferredFetch()
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const call = getSite()
        await act(async () => { await vi.advanceTimersByTimeAsync(2500) })

        const style = getComputedStyle(notice())
        expect(style.position).toBe('fixed')
        expect(style.alignItems).toBe('center')
        expect(style.justifyContent).toBe('center')
        // Not `pointerEvents: none`: the layer takes the clicks.
        expect(style.pointerEvents).not.toBe('none')

        await act(async () => { release(ok({ data: {} })); await call })
    })

    test('the glass is its own layer, so the blur never reaches the notice', async () => {
        const { fetchMock, release } = deferredFetch()
        vi.stubGlobal('fetch', fetchMock)
        mount()

        const call = getSite()
        await act(async () => { await vi.advanceTimersByTimeAsync(2500) })

        const glass = screen.getByTestId('waking-glass')
        const style = getComputedStyle(glass)
        expect(style.backdropFilter || style.webkitBackdropFilter).toContain('blur')
        // A backdrop-filter on the wrapper would blur the dialog along with
        // the page, so the glass has to be a sibling of it and not a parent.
        expect(glass.contains(screen.getByText(/waking the server up/i))).toBe(false)

        await act(async () => { release(ok({ data: {} })); await call })
    })

    test('a subscriber is dropped when the notice unmounts', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ok({ data: {} })))
        const { unmount } = mount()
        unmount()

        // Nothing to assert on the DOM; this is about the store not holding a
        // reference to a component that is gone.
        const seen = []
        const stop = subscribeToApiStatus((status) => seen.push(status))
        const { fetchMock, release } = deferredFetch()
        vi.stubGlobal('fetch', fetchMock)

        const call = getSite()
        await act(async () => { await vi.advanceTimersByTimeAsync(2500) })
        await act(async () => { release(ok({ data: {} })); await call })

        expect(seen).toEqual(['waking', 'idle'])
        stop()
    })
})
