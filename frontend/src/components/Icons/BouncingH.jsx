import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'

// The "H" uses three rectangles to maintain proportion
const BARS = [
  { x: 13, y: 10, width: 12, height: 44 }, // left stem
  { x: 39, y: 10, width: 12, height: 44 }, // right stem
  { x: 25, y: 27, width: 14, height: 11 }, // crossbar
]

const SPARKLES = [
  { x: 7, y: 30, size: 3, accent: true, delay: '0s' },
  { x: 60, y: 5, size: 4, accent: false, delay: '0.55s' },
  { x: 60, y: 60, size: 3, accent: false, delay: '1.1s' },
]

// How far the letter lifts off its shadow, in viewBox units.
const HOP = 5
const SHADOW_OFFSET = 3

function Plus({ x, y, size, color, delay, animate }) {
  const arm = Math.max(1, Math.round(size / 3))
  return (
    <Box
      component="g"
      fill={color}
      sx={{
        transformOrigin: `${x}px ${y}px`,
        animation: animate ? `pc-h-twinkle 1.6s ${delay} steps(1, end) infinite` : 'none',
      }}
    >
      <rect x={x - size} y={y - arm / 2} width={size * 2} height={arm} />
      <rect x={x - arm / 2} y={y - size} width={arm} height={size * 2} />
    </Box>
  )
}

export default function BouncingH({ size = 96, title = 'Hannah' }) {
  const theme = useTheme()
  const accent = theme.palette.primary.main
  const shadow = theme.palette.mode === 'dark' ? '#000000' : '#1A1A1A'
  const spark = theme.custom.titleBar.text

  const decorative = title === null

  return (
    <Box
      component="svg"
      data-testid="bouncing-h"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : title}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      shapeRendering="crispEdges"
      sx={{
        display: 'block',
        '@keyframes pc-h-hop': {
          '0%, 100%': { transform: 'translateY(0)' },
          '45%': { transform: `translateY(-${HOP}px)` },
        },
        '@keyframes pc-h-twinkle': {
          '0%, 60%': { opacity: 1 },
          '61%, 100%': { opacity: 0 },
        },
        // A looping hop is a vestibular trigger, so park the whole mark.
        '@media (prefers-reduced-motion: reduce)': {
          '& g': { animation: 'none !important' },
        },
        margin: '16px'
      }}
    >
      {/* Shadow: a fixed copy of the letter the hop lifts away from. */}
      <g fill={shadow}>
        {BARS.map((bar) => (
          <rect
            key={`shadow-${bar.x}-${bar.y}`}
            {...bar}
            x={bar.x + SHADOW_OFFSET}
            y={bar.y + SHADOW_OFFSET}
          />
        ))}
      </g>

      <Box component="g" fill={accent} sx={{ animation: 'pc-h-hop 1.6s ease-in-out infinite' }}>
        {BARS.map((bar) => (
          <rect key={`bar-${bar.x}-${bar.y}`} {...bar} />
        ))}
      </Box>

      {SPARKLES.map((sparkle) => (
        <Plus
          key={`${sparkle.x}-${sparkle.y}`}
          {...sparkle}
          color={sparkle.accent ? accent : spark}
          animate
        />
      ))}
    </Box>
  )
}
