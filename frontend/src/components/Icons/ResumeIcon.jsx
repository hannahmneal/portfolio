import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'

// The geometry comes from the mock-ups in issue #76, in a
// 197 x 244 viewBox so the icon sits flush against its own edges.
const STROKE = 15

// The outline, drawn as rectangles so the edges stay sharp at any size.
const OUTLINE = [
  { x: 0, y: 0, width: STROKE, height: 244 },    // left edge
  { x: 0, y: 0, width: 167, height: STROKE },    // top edge, out to the cut corner
  { x: 137, y: 0, width: STROKE, height: 61 },   // cut corner, going down
  { x: 137, y: 46, width: 60, height: STROKE },  // cut corner, going right
  { x: 182, y: 46, width: STROKE, height: 198 }, // right edge
  { x: 0, y: 229, width: 197, height: STROKE },  // bottom edge
]

const TEXT_LINES = [
  { x: 46, y: 77, width: 106, height: STROKE },
  { x: 46, y: 122, width: 106, height: STROKE },
  { x: 46, y: 168, width: 75, height: STROKE },
]

// The accent block at the bottom left.
const ACCENT_BLOCK = { x: 15, y: 183, width: 76, height: 45 }

// The resume paper, with the corner cut away.
const PAGE = 'M15,15 H137 V61 H182 V229 H15 Z'

/**
 * The resume icon
 *
 * `size` is the height in pixels. The width follows from the viewBox, so the
 * icon keeps its proportions at every size.
 */
export default function ResumeIcon({ size = 64, title = 'Resume', sx, ...rest }) {
  const theme = useTheme()
  const dark = theme.palette.mode === 'dark'
  // The outline must read against the page behind the icon, not against the
  // white of the paper, so it changes with the mode.
  const ink = dark ? '#CACDD2' : '#1A1A1A'
  const accent = theme.palette.primary.main

  const decorative = title === null

  return (
    <Box
      component="svg"
      data-testid="resume-icon"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : title}
      viewBox="0 0 197 244"
      preserveAspectRatio="xMidYMid meet"
      shapeRendering="crispEdges"
      // The height is set in CSS, not as an SVG attribute, because the
      // attribute takes only a plain length. The viewBox gives the icon its
      // aspect ratio, so an automatic width keeps it in proportion.
      // The caller's `sx` comes last, so it can override anything here.
      sx={[{ display: 'block', height: size, width: 'auto' }, ...(Array.isArray(sx) ? sx : [sx])]}
      {...rest}
    >
      <path d={PAGE} fill="#FFFFFF" />

      <g fill={ink}>
        {OUTLINE.map((part) => (
          <rect key={`outline-${part.x}-${part.y}`} {...part} />
        ))}
        {TEXT_LINES.map((line) => (
          <rect key={`line-${line.y}`} {...line} />
        ))}
      </g>

      <rect {...ACCENT_BLOCK} fill={accent} />
    </Box>
  )
}
