import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import Box from '@mui/material/Box';
import { Window } from "../components/Window"
import BouncingH from "../components/Icons/BouncingH"
import { useState, useEffect } from 'react';
import { getProfile } from '../servers/portfolioApi';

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
      <h1 style={{ font: theme.typography.h1.fontFamily }}>Home</h1>
      <Window title="H.Neal App">
        <Box style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BouncingH size={120} />
           <div style={{ flexDirection: "column", justifyContent: "flex-start" }}>
              <p style={{
                fontFamily: theme.typography.tagline.fontFamily,
                fontSize: theme.typography.tagline.fontSize,
                fontWeight: theme.typography.tagline.fontWeight
              }}>
                {data?.tagline}
              </p>
              <h2 style={{
                fontFamily: theme.typography.h2.fontFamily,
                color: theme.palette.secondary.main,
                fontSize: theme.typography.h2.fontSize,
                fontWeight: theme.typography.h2.fontWeight
              }}
              >{data?.greeting}
              </h2>
              <p style={{
                fontFamily: theme.typography.body2.fontFamily,
                fontSize: theme.typography.body2.fontSize,
                fontWeight: theme.typography.body2.fontWeight,
              }}>{data?.summary}</p>
           </div>
          </Box>
      </Window>
    </>
  )
}
