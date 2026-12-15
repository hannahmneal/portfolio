import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import GuestbookIcon from '../components/Icons/GuestbookIcon'
import { Window } from '../components/Window'

export default function Guestbook() {
  const theme = useTheme()

  return (
    <>
      <h1>Guestbook</h1>
      <Window>
        <Box sx={{ display: 'flex', justifyContent: 'flex-start', pt: 3 }}>
          <GuestbookIcon size={96} sx={{ margin: theme.custom.icon.margin }} />
        </Box>
      </Window>
    </>
  )
}
