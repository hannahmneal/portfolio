import { useSyncExternalStore } from 'react'
import { Box, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { Window } from './Window'
import { getApiStatus, subscribeToApiStatus } from '../servers/portfolioApi'

// The API sleeps when nobody visits, and Render takes its time waking it. The
// pages render their fallback text straight away, so this is not a loading
// screen standing in for the page — it is the reason the page looks half
// filled, which a visitor otherwise has to guess at.
//
// It is deliberately not a modal: the fallback content is readable and worth
// reading while the wait goes on, so this sits at the bottom of the viewport
// and blocks nothing.

// The barber-pole stripes, the classic "this is working, and no, there is no
// percentage to show you". The width of one diagonal band.
const STRIPE_WIDTH = 14

export default function WakingNotice() {
  const theme = useTheme()
  const { window: win, sunken } = theme.custom
  const accent = theme.palette.primary.main

  // The status lives outside React, in the API client, because four
  // components start these reads independently. `useSyncExternalStore` is
  // what subscribes to that without a render-then-correct: there is no window
  // in which this component shows a status the client has already moved on
  // from.
  const waking = useSyncExternalStore(subscribeToApiStatus, getApiStatus, getApiStatus) === 'waking'

  if (!waking) return null

  return (
    <Box
      // "status" rather than "alert": a screen reader should finish the
      // sentence it is on before mentioning this.
      role="status"
      aria-live="polite"
      data-testid="waking-notice"
      sx={{
        position: 'fixed',
        left: 0,
        right: 0,
        // Clear of the footer, and of an iOS home indicator.
        bottom: `calc(16px + env(safe-area-inset-bottom, 0px))`,
        zIndex: theme.zIndex.snackbar,
        display: 'flex',
        justifyContent: 'center',
        // The bar is the only thing here worth clicking on, and it is not.
        pointerEvents: 'none',
        px: 2,
        animation: 'waking_notice_in 220ms ease-out both',
        '@keyframes waking_notice_in': {
          from: { opacity: 0, transform: 'translateY(8px)' },
          to: { opacity: 1, transform: 'translateY(0)' },
        },
        '@media (prefers-reduced-motion: reduce)': {
          animation: 'none',
        },
      }}
    >
      <Window
        title="Connecting"
        sx={{
          // The Window's own 24px margin would push it off the bottom edge.
          m: 0,
          width: 'min(360px, 100%)',
          // The Window's 24px body padding is sized for a page panel; this is
          // a strip of status text. Named by what it is not, because the body
          // is the one child of a Window that carries no class.
          '& > :not(.window_title_container)': { p: '14px 16px' },
        }}
      >
        <Typography
          variant="body2"
          component="p"
          sx={{ m: 0, color: theme.palette.text.primary, fontWeight: 600 }}
        >
          Waking the server up&hellip;
        </Typography>
        <Typography
          variant="body2"
          component="p"
          sx={{ m: '2px 0 10px', color: theme.palette.text.secondary, fontSize: 13 }}
        >
          This site sleeps when nobody is around. A few seconds.
        </Typography>

        {/* The bar reports that work is happening, not how much is left, so
            it carries no progressbar role and no value for one. */}
        <Box
          aria-hidden="true"
          sx={{
            height: 14,
            border: `1px solid ${win.border}`,
            backgroundColor: sunken.bg,
            boxShadow: sunken.shadow,
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              height: '100%',
              // Twice the width so the stripes can slide one full period to
              // the left and land exactly where they started: the loop has no
              // seam in it.
              width: `calc(100% + ${STRIPE_WIDTH * 2}px)`,
              marginLeft: `-${STRIPE_WIDTH * 2}px`,
              background: `repeating-linear-gradient(
                -45deg,
                ${accent} 0 ${STRIPE_WIDTH / 2}px,
                transparent ${STRIPE_WIDTH / 2}px ${STRIPE_WIDTH}px
              )`,
              animation: 'waking_notice_stripes 700ms linear infinite',
              '@keyframes waking_notice_stripes': {
                from: { transform: 'translateX(0)' },
                to: { transform: `translateX(${STRIPE_WIDTH * 2}px)` },
              },
              // Someone who has asked for less movement still needs to see
              // that something is pending, so the stripes stay and only the
              // sliding stops.
              '@media (prefers-reduced-motion: reduce)': {
                animation: 'none',
                marginLeft: 0,
                width: '100%',
                opacity: 0.75,
              },
            }}
          />
        </Box>
      </Window>
    </Box>
  )
}
