import { render, screen } from '@testing-library/react'
import BouncingH from '../src/components/Icons/BouncingH'
import { AppThemeProvider } from '../src/theme'

function renderIcon(props) {
  return render(
    <AppThemeProvider>
      <BouncingH {...props} />
    </AppThemeProvider>,
  )
}

test('renders the letter, its shadow, and three sparkles', () => {
  const { container } = renderIcon()
  const svg = screen.getByTestId('bouncing-h')
  expect(svg).toBeInTheDocument()
  // 3 bars + 3 shadow bars + 2 rects per sparkle.
  expect(container.querySelectorAll('rect')).toHaveLength(12)
})

test('carries a label by default and goes silent when decorative', () => {
  const { unmount } = renderIcon()
  expect(screen.getByRole('img', { name: 'Hannah' })).toBeInTheDocument()
  unmount()

  renderIcon({ title: null })
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.getByTestId('bouncing-h')).toHaveAttribute('aria-hidden', 'true')
})
