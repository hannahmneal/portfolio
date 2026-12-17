import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { Window } from "../components/Window"
import BouncingH from "../components/Icons/BouncingH"
import { useState, useEffect, Fragment } from 'react';
import { getProfile } from '../servers/portfolioApi';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';

// Splits the tagline on its bullets so the gap around each one is CSS, not
// characters in the data. Any spacing the API happens to send is trimmed off.
function splitTagline(tagline) {
  return (tagline ?? '')
    .split('\u2022')
    .map((part) => part.trim())
    .filter(Boolean)
}

export default function Home() {
  const theme = useTheme();
  const [
    data,
    setData
  ] = useState({})

useEffect(()=> {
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

  return (
    <>
      <Box sx={{ display: 'flex', justifyContent: 'center', pt: 3 }}>
      </Box>
      <h1 style={{ fontFamily: theme.typography.h1.fontFamily }}>Home</h1>
      <Window title="H.Neal App">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ flex: 'none' }}>
            <BouncingH size={140} />
          </Box>
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 1,
              maxWidth: '52ch',
            }}
          >
            <Box
              component="p"
              sx={{
                fontFamily: theme.typography.tagline.fontFamily,
                fontSize: theme.typography.tagline.fontSize,
                fontWeight: theme.typography.tagline.fontWeight,
                color: theme.palette.text.secondary,
                '& .tagline_separator': {
                  px: '0.6em', // the space betwen each "\u2022" character (a bullet point, '•')
                  color: theme.palette.primary.main,
                },
              }}
            >
              {splitTagline(data?.tagline).map((part, i) => (
                <Fragment key={i}>
                  {i > 0 && (
                    <Box component="span" className="tagline_separator" aria-hidden="true">
                      &bull;
                    </Box>
                  )}
                  {part}
                </Fragment>
              ))}
            </Box>
            <h2 style={{
              fontFamily: theme.typography.h2.fontFamily,
              color: theme.palette.text.primary,
              fontSize: theme.typography.h2.fontSize,
              fontWeight: theme.typography.h2.fontWeight
            }}
            >{data?.greeting}
            </h2>
            <p style={{
              fontFamily: theme.typography.body2.fontFamily,
              fontSize: theme.typography.body2.fontSize,
              fontWeight: theme.typography.body2.fontWeight,
              color: theme.palette.text.secondary,
              textAlign: 'start'
            }}>{data?.summary}</p>
            <Box sx={{ display: 'flex' }}>
              <PrimaryButton
                href="https://github.com/hannahmneal/portfolio"
                target="_blank"
              >
                See selected work
              </PrimaryButton>
              <SecondaryButton
                href="https://www.linkedin.com/in/hannah-neal"
                target="_blank"
              >
                About me
              </SecondaryButton>
            </Box>
          </Box>
        </Box>
      </Window>
    </>
  )
}
