import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { Window } from "../components/Window"
import BouncingH from "../components/Icons/BouncingH"

export default function Home() {
  const theme = useTheme();
  return (
    <>
      <Box sx={{ display: 'flex', justifyContent: 'center', pt: 3 }}>
      </Box>
      <h1 style={{ font: theme.typography.h1.fontFamily }}>Home</h1>
      <Window title="H.Neal App">
        <Box style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <BouncingH size={120} />
          <p>I am the content!</p>
        </Box>
      </Window>
    </>
  )
}
