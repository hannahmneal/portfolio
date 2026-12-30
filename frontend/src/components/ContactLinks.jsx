import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { SecondaryButton, GhostButton } from './Buttons'

// The contact block from GET /portfolio/profile, rendered as links.
export default function ContactLinks({ contact }) {
  const theme = useTheme()
  const links = contact?.links ?? []
  const mailto = contact?.mailto

  if (!mailto && links.length === 0) return null

  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center' }}>
      {mailto ? <SecondaryButton href={mailto}>Email me</SecondaryButton> : null}

      {links.map((link) => {
        // The guestbook is a page on this site, so it opens in this tab. The
        // rest are somewhere else and open in a new one.
        const isInternal = link.url?.startsWith('/') || link.url?.includes('redqueen.run')
        return (
          <GhostButton
            key={link.url}
            href={link.url}
            target={isInternal ? undefined : '_blank'}
            sx={{ color: theme.palette.text.primary }}
          >
            {link.label}
          </GhostButton>
        )
      })}
    </Box>
  )
}
