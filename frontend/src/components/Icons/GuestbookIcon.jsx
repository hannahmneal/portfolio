import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'

// mock-ups defined in issue #81. View box is 91 x 112.
const FRAME = { x: 0, y: 0, width: 91, height: 112 }
const SPINE = { x: 7, y: 7, width: 14, height: 98 }
const PAGE = { x: 21, y: 7, width: 63, height: 98 }

const TEXT_LINES = [
  { x: 36, y: 28, width: 34, height: 7 },
  { x: 36, y: 50, width: 34, height: 7 },
  { x: 36, y: 72, width: 20, height: 7 },
]

// Float: how far the book rises and falls
const FLOAT_DISTANCE = 5
const FLOAT_DURATION = '2.2s'

// How much the whole icon darkens under the pointer. Light mode starts from
// white.
const HOVER_BRIGHTNESS = { light: 0.55, dark: 0.6 }

/**
 * The guestbook icon.
 *
 * `size` sets the height and accepts any CSS length. `animated` adds the float
 * and the drop shadow (turn it off for a flat icon). The icon darkens
 * under the pointer, so it can sit inside a link without further styling.
 */
export default function GuestbookIcon({
  size = 64,
  title = 'Guestbook',
  animated = true,
  sx,
  ...rest
}) {
  const theme = useTheme()
  const dark = theme.palette.mode === 'dark'
  const ink = dark ? '#CACDD2' : '#1A1A1A'
  const paper = dark ? '#2A2F37' : '#FFFFFF'
  const spine = theme.palette.primary.main
  const shadow = dark ? 'rgba(0,0,0,0.55)' : 'rgba(26,26,26,0.35)'

  const decorative = title === null
  const dim = `brightness(${dark ? HOVER_BRIGHTNESS.dark : HOVER_BRIGHTNESS.light})`
  // The shadow belongs to the float: it is what the book rises away from.
  const drop = animated ? ` drop-shadow(5px 5px 0 ${shadow})` : ''

  return (
    <Box
      component="svg"
      data-testid="guestbook-icon"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : title}
      viewBox="0 0 91 112"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      sx={[
        {
          display: 'block',
          height: size,
          width: 'auto',
          overflow: 'visible', // so the drop shadow is not clipped
          filter: drop.trim() || 'none',
          '@keyframes pc-guestbook-float': {
            '0%, 100%': { transform: 'translateY(0)' },
            '50%': { transform: `translateY(-${FLOAT_DISTANCE}px)` },
          },
          '& .pc-book': {
            animation: animated
              ? `pc-guestbook-float ${FLOAT_DURATION} ease-in-out infinite`
              : 'none',
          },
          '&:hover': { filter: `${dim}${drop}` },
          // Motion that never stops is a vestibular trigger, so park it. The
          // shadow stays: it is part of how the icon looks, not of the motion.
          '@media (prefers-reduced-motion: reduce)': {
            '& .pc-book': { animation: 'none' },
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
      {...rest}
    >
      <g className="pc-book">
        <rect {...FRAME} fill={ink} />
        <rect {...SPINE} fill={spine} />
        <rect {...PAGE} fill={paper} />
        {TEXT_LINES.map((line) => (
          <rect key={`line-${line.y}`} {...line} fill={ink} />
        ))}
      </g>
    </Box>
  )
}
