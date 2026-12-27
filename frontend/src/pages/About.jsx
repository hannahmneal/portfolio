import { useEffect, useState } from 'react'
import { useTheme } from '@mui/material/styles'
import { Box } from '@mui/material'
import { Window } from '../components/Window'
import ResumeDownload from '../components/ResumeDownload'
import ContactLinks from '../components/ContactLinks'
import { getProfile } from '../servers/portfolioApi'

// `about` is one block of prose with blank lines between paragraphs. Split on
// those rather than rendering it into a single <p>, so a line break the author
// typed is a line break the reader sees.
function paragraphs(text) {
  return (text ?? '')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
}

export default function About() {
  const theme = useTheme()
  const [data, setData] = useState({})

  // Home and About read the same endpoint
  useEffect(() => {
    let active = true
    getProfile()
      .then((p) => {
        if (active) setData(p)
      })
      .catch((err) => console.error('Profile fetch failed', err))
    return () => {
      active = false
    }
  }, [])

  const body = paragraphs(data?.about)

  return (
    <>
      <h1 style={{ fontFamily: theme.typography.h1.fontFamily }}>About</h1>
      <Box>
        <Window title="About me">
          {body.length > 0 ? (
            body.map((para, i) => (
              <Box
                component="p"
                key={i}
                sx={{
                  fontFamily: theme.typography.body2.fontFamily,
                  fontSize: theme.typography.body2.fontSize,
                  fontWeight: theme.typography.body2.fontWeight,
                  color: theme.palette.text.secondary,
                  textAlign: 'start',
                  maxWidth: '68ch',
                }}
              >
                {para}
              </Box>
            ))
          ) : (
            // Shown while the fetch is in flight and if `about` is still empty.
            // Honest about being unwritten rather than rendering placeholder
            // copy that could reach production looking deliberate.
            <Box component="p" sx={{ color: theme.palette.text.secondary }}>
              Nothing here yet.
            </Box>
          )}
        </Window>

        <Window title="Resume">
          <Box sx={{ margin: theme.custom.icon.margin }}>
            <ResumeDownload resume={data?.resume} />
          </Box>
        </Window>

        <Window title="Contact">
          <ContactLinks contact={data?.contact} />
        </Window>
      </Box>
    </>
  )
}
