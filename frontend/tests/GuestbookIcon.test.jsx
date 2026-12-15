import { render, screen } from '@testing-library/react'
import GuestbookIcon from '../src/components/Icons/GuestbookIcon'
import { AppThemeProvider } from '../src/theme'

function renderIcon(props) {
  return render(
    <AppThemeProvider>
      <GuestbookIcon {...props} />
    </AppThemeProvider>,
  )
}

// The stylesheet is read directly, because jsdom resolves a computed height to
// pixels and that would hide the unit the icon was given. Only the rules for
// this icon's own class count: the styles of earlier tests stay in the page.
function cssFor(element) {
  const classes = Array.from(element.classList)
  return Array.from(document.querySelectorAll('style'))
    .flatMap((tag) => tag.textContent.split('}'))
    .filter((rule) => classes.some((name) => rule.includes(`.${name}`)))
    .join('}')
}

function renderIconCss(props) {
  const { container } = renderIcon(props)
  return cssFor(container.querySelector('svg'))
}

test('draws the frame, the spine, the page, and three lines', () => {
  const { container } = renderIcon()
  expect(screen.getByTestId('guestbook-icon')).toBeInTheDocument()
  expect(container.querySelectorAll('rect')).toHaveLength(6)
})

test('keeps its proportions, whatever the size', () => {
  const { container } = renderIcon({ size: '2.5em' })
  const svg = container.querySelector('svg')
  expect(svg).toHaveAttribute('viewBox', '0 0 91 112')
  expect(svg).not.toHaveAttribute('width')
  expect(svg).not.toHaveAttribute('height')
  expect(cssFor(svg)).toContain('height:2.5em')
})

test('floats and casts a shadow by default', () => {
  const css = renderIconCss()
  expect(css).toContain('pc-guestbook-float')
  expect(css).toContain('drop-shadow')
  // The float stops for anybody who asked for less motion.
  expect(css).toContain('prefers-reduced-motion')
})

test('stays flat when the float is turned off', () => {
  const css = renderIconCss({ animated: false })
  expect(css).not.toContain('drop-shadow')
  expect(css).toContain('animation:none')
})

test('darkens under the pointer', () => {
  expect(renderIconCss()).toContain('brightness(')
})

test('lets the caller add styles and attributes', () => {
  const { container } = renderIcon({ sx: { margin: '4px' }, 'data-slot': 'guestbook' })
  const svg = container.querySelector('svg')
  expect(cssFor(svg)).toContain('margin:4px')
  expect(svg).toHaveAttribute('data-slot', 'guestbook')
})

test('carries a label by default and goes silent when decorative', () => {
  const { unmount } = renderIcon()
  expect(screen.getByRole('img', { name: 'Guestbook' })).toBeInTheDocument()
  unmount()

  renderIcon({ title: null })
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByTestId('guestbook-icon')).toHaveAttribute('aria-hidden', 'true')
})
