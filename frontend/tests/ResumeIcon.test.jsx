import { render, screen } from '@testing-library/react'
import ResumeIcon from '../src/components/Icons/ResumeIcon'
import { AppThemeProvider } from '../src/theme'

function renderIcon(props) {
  return render(
    <AppThemeProvider>
      <ResumeIcon {...props} />
    </AppThemeProvider>,
  )
}

test('draws the page, its lines, and the accent block', () => {
  const { container } = renderIcon()
  const svg = screen.getByTestId('resume-icon')
  expect(svg).toBeInTheDocument()
  // 6 outline parts + 3 text lines + the accent block.
  expect(container.querySelectorAll('rect')).toHaveLength(10)
  expect(container.querySelectorAll('path')).toHaveLength(1)
})

test('keeps its proportions, whatever the size', () => {
  const svg = renderIcon({ size: 200 }).container.querySelector('svg')
  // Only the height is set; the viewBox gives the width.
  expect(svg).toHaveAttribute('viewBox', '0 0 197 244')
  expect(svg).not.toHaveAttribute('width')
  expect(svg).not.toHaveAttribute('height')
  expect(svg).toHaveStyle({ height: '200px', width: 'auto' })
})

// The stylesheet is read directly, because jsdom resolves a computed height
// to pixels and that would hide the unit the icon was given.
function renderedCss() {
  return Array.from(document.querySelectorAll('style'))
    .map((tag) => tag.textContent)
    .join('')
}

test.each(['1.5em', '10vh', '100%', 'clamp(24px, 4vw, 64px)'])(
  'takes %s as its height',
  (size) => {
    renderIcon({ size })
    expect(renderedCss()).toContain(`height:${size}`)
  },
)

test('lets the caller add styles and attributes', () => {
  const { container } = renderIcon({ sx: { margin: '4px' }, 'data-slot': 'resume' })
  const svg = container.querySelector('svg')
  expect(renderedCss()).toContain('margin:4px')
  expect(svg).toHaveAttribute('data-slot', 'resume')
})

test('carries a label by default and goes silent when decorative', () => {
  const { unmount } = renderIcon()
  expect(screen.getByRole('img', { name: 'Resume' })).toBeInTheDocument()
  unmount()

  renderIcon({ title: null })
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByTestId('resume-icon')).toHaveAttribute('aria-hidden', 'true')
})
