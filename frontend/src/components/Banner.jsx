import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { getProfile } from '../servers/portfolioApi'

const FALLBACK_MESSAGE = 'WELCOME!!!'
const SEPARATOR = '▪' // ▪

// One "unit" is the banner message plus its trailing separator and spacing.
const unitText = (message) => `${message}  ${SEPARATOR}  `

export default function Banner() {
  const theme = useTheme()
  const { banner } = theme.custom

  // The banner renders with the fallback text immediately and swaps in the fetched text when it's ready.
  const [message, setMessage] = useState(FALLBACK_MESSAGE)

  useEffect(() => {
    let active = true
    getProfile()
      .then((profile) => {
        if (active && profile?.banner) setMessage(profile.banner)
      })
      .catch((err) => console.error('Banner: profile fetch failed', err))
    return () => {
      active = false
    }
  }, [])

  const frameRef = useRef(null)
  const unitRef = useRef(null)
  const [frameWidth, setFrameWidth] = useState(0)
  const [unitWidth, setUnitWidth] = useState(0)

  // Track the viewport width of the banner.
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => {
      setFrameWidth(entry.contentRect.width)
    })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  // Measure one unit in the real font.
  useLayoutEffect(() => {
    let active = true
    const measure = () => {
      if (active && unitRef.current) {
        setUnitWidth(unitRef.current.getBoundingClientRect().width)
      }
    }
    measure()
    document.fonts?.ready.then(measure)
    return () => {
      active = false
    }
  }, [message, banner.fontSize, theme.typography.subtitle1.fontFamily])

  // Enough units that one strip always covers the frame, so another unit is in
  // place before the first strip clears the left edge.
  const repeats =
    unitWidth > 0 && frameWidth > 0 ? Math.max(1, Math.ceil(frameWidth / unitWidth)) : 1
  const stripWidth = repeats * unitWidth
  const stripText = unitText(message).repeat(repeats)

// Duration follows from the width, which holds the
// scroll at a constant speed regardless of message 
// length.
  const durationSeconds = stripWidth > 0 ? Math.max(1, stripWidth / banner.speed) : 1

  const stripSx = {
    fontFamily: theme.typography.subtitle1.fontFamily,
    fontSize: `${banner.fontSize}px`,
    whiteSpace: 'pre',
    flex: '0 0 auto',
    color: banner.text,
  }

  return (
    // The banner message is pure decoration, so the whole strip is hidden from
    // assistive tech (otherwise it would be read out once per repeat).🫥
    <Box
      ref={frameRef}
      aria-hidden="true"
      sx={{
        overflow: 'hidden',
        padding: `${banner.paddingY}px 0`,
        bgcolor: banner.bg,
        borderBottom: banner.borderBottom,
        position: 'relative',
      }}
    >
      <Box
        data-testid="banner-marquee"
        sx={{
          display: 'flex',
          width: 'max-content',
          willChange: 'transform',
          '@keyframes pc-marquee': {
            '0%': { transform: 'translateX(0)' },
            '100%': { transform: `translateX(-${stripWidth}px)` },
          },
          animation: `pc-marquee ${durationSeconds}s linear infinite`,
          // Endless horizontal motion is a vestibular trigger, so park it.
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        }}
      >
        <Box component="span" sx={stripSx}>
          {stripText}
        </Box>
        <Box component="span" sx={stripSx}>
          {stripText}
        </Box>
      </Box>

      {/* Off-layout ruler: one unit, same type, measured not shown. */}
      <Box
        ref={unitRef}
        component="span"
        aria-hidden="true"
        sx={{
          ...stripSx,
          position: 'absolute',
          top: 0,
          left: 0,
          visibility: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {unitText(message)}
      </Box>
    </Box>
  )
}
