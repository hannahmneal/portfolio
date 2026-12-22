import { useEffect, useState } from 'react'
import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { NavLink } from 'react-router'
import { getSite } from '../servers/portfolioApi'

// TODO: Make the copyright in the footer programmatic

// 👇🏻 "Back to top" is a plain anchor to the #top target, not a route.
const FOOTER_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About' },
  { to: '/work', label: 'Work' },
  { to: '/now', label: 'Now' },
  { to: '/guestbook', label: 'Guestbook' },
]

const VISITOR_COUNT = '001337'
const FALLBACK_STATUS = 'online & sleepy'
const FALLBACK_LAST_UPDATED = '2026'
const FALLBACK_CHEEK = 'Made with 🥐, ☕️, 🎧, and ❤️.'

// `datetime_updated` arrives as an ISO instant (the API decides the format, not
// JSON.stringify). Rendered as M/D/YYYY.
// 👇🏻 Read in UTC, so the date shown is the one the API recorded and does not
// shift backwards a day for visitors west of Greenwich.
const formatLastUpdated = (iso) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return FALLBACK_LAST_UPDATED
    // `getUTCMonth` counts from 0; `getUTCDate` is the day of the month,
    // unlike `getUTCDay`, which is the day of the week.
    return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${date.getUTCFullYear()}`
}

export default function Footer() {
  const theme = useTheme()

  // The footer is mounted once by the layout, not per route, so this is one
  // fetch per visit rather than one per navigation.
  const [site, setSite] = useState(null)

  useEffect(() => {
    let active = true
    getSite()
      .then((data) => {
        if (active) setSite(data)
      })
      .catch((err) => console.error('Footer: site fetch failed', err))
    return () => {
      active = false
    }
  }, [])

  const status = site?.status ?? FALLBACK_STATUS
  const lastUpdated = site?.datetime_updated
    ? formatLastUpdated(site.datetime_updated)
    : FALLBACK_LAST_UPDATED
  const cheek = site?.cheek ?? FALLBACK_CHEEK
  const { footer, hoverInvert } = theme.custom
  const accent = theme.palette.primary.main
  const text = theme.palette.text.primary
  const muted = theme.palette.text.secondary

  // Shared look for both the routed links and the "Back to top" anchor.
  const linkSx = {
    fontFamily: theme.typography.fontFamily,
    fontWeight: 600,
    fontSize: '14px',
    textDecoration: 'none',
    display: 'inline-block',
    padding: '8px 10px',
    borderRadius: '3px',
    color: text,
    '&[aria-current="page"], &:hover, &:focus-visible': {
      bgcolor: hoverInvert.bg,
      color: hoverInvert.text,
      outline: 'none',
    },
  }

  // A sunken status pane. Row 2 is a strip of these.
  const paneSx = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 12px',
    minHeight: footer.pane.minHeight,
    border: `1px solid ${footer.pane.border}`,
    bgcolor: footer.pane.bg,
    boxShadow: footer.pane.shadow,
    fontFamily: theme.typography.caption.fontFamily,
    fontSize: '12px',
    color: text,
  }

  return (
    <Box
      component="footer"
      sx={{
        mt: 'auto',
        borderTop: `2px solid ${footer.border}`,
        bgcolor: footer.bg,
        boxShadow: footer.shadow,
        color: text,
      }}
    >
      <Box
        sx={{
          maxWidth: footer.maxWidth,
          mx: 'auto',
          padding: '22px 24px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {/* Row 1: logo, copyright, pipe-separated links */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px 24px',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Box
              aria-hidden="true"
              sx={{
                width: 18,
                height: 18,
                bgcolor: accent,
                border: `1px solid ${footer.boxIconShadow}`,
                boxShadow: `2px 2px 0 ${footer.boxIconShadow}`,
              }}
            />
            <Box
              component="span"
              sx={{
                fontFamily: theme.typography.h3.fontFamily,
                fontWeight: 700,
                fontSize: '18px',
              }}
            >
              H.Neal
            </Box>
            <Box
              component="span"
              sx={{
                fontFamily: theme.typography.caption.fontFamily,
                fontSize: '12px',
                color: muted,
              }}
            >
              &copy; 2026
            </Box>
          </Box>

          <Box
            component="nav"
            aria-label="Footer"
            sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px' }}
          >
            {FOOTER_LINKS.map(({ to, label }) => (
              <Box key={to} sx={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                <Box component={NavLink} to={to} end={to === '/'} sx={linkSx}>
                  {label}
                </Box>
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    fontFamily: theme.typography.caption.fontFamily,
                    fontSize: '14px',
                    color: footer.pipe,
                  }}
                >
                  |
                </Box>
              </Box>
            ))}
            <Box component="a" href="#top" sx={linkSx}>
              Back to top &#9652;
            </Box>
          </Box>
        </Box>

        {/* Row 2: the status bar */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <Box component="span" sx={{ ...paneSx, flex: '1 1 200px' }}>
            <Box
              aria-hidden="true"
              sx={{
                width: 9,
                height: 9,
                bgcolor: accent,
                border: `1px solid ${footer.boxIconShadow}`,
                '@keyframes pc-blink': { '50%': { opacity: 0 } },
                animation: 'pc-blink 1s steps(1) infinite',
              }}
            />
            Status: {status}
          </Box>

          <Box component="span" sx={{...paneSx, flex: '.5 1 200px'}}>
            Last updated: {lastUpdated}
          </Box>

          <Box component="span" sx={paneSx}>
            Visitors
            {/* The tiles are decorative; the count is announced once via the label. */}
            <Box
              component="span"
              aria-label={VISITOR_COUNT}
              sx={{ display: 'inline-flex', gap: '2px' }}
            >
              {VISITOR_COUNT.split('').map((digit, i) => (
                <Box
                  key={i}
                  component="span"
                  aria-hidden="true"
                  sx={{
                    width: 22,
                    height: 28,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: theme.typography.subtitle1.fontFamily,
                    fontSize: '15px',
                    borderRadius: '2px',
                    bgcolor: footer.digit.bg,
                    color: footer.digit.text,
                    border: footer.digit.border,
                    flex: 'none',
                  }}
                >
                  {digit}
                </Box>
              ))}
            </Box>
          </Box>
          <Box component="span" sx={{ ...paneSx, flex: '.5 1 200px' }}>
            {cheek}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
