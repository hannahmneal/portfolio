import { useState } from 'react'
import { Box } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { PrimaryButton } from './Buttons'
import ResumeIcon from './Icons/ResumeIcon'
import { downloadResume } from '../servers/portfolioApi'

// Human-readable bytes. The API reports an exact byte count; nobody
// wants to know a resume is 184,320 bytes.
function readableSize(bytes) {
  if (!bytes) return null
  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

 // The "Download resume" control.
export default function ResumeDownload({ resume }) {
  const theme = useTheme()
  const [state, setState] = useState({ busy: false, message: null, failed: false })

  const available = Boolean(resume?.available)
  const limit = resume?.dailyDownloadLimit
  const size = readableSize(resume?.byteSize)

  async function handleClick() {
    setState({ busy: true, message: null, failed: false })
    const result = await downloadResume(resume?.filename ?? 'resume.pdf')
    setState({
      busy: false,
      failed: !result.ok,
      message: result.ok ? 'Downloaded.' : result.message,
    })
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <ResumeIcon size={60} />
        <PrimaryButton onClick={handleClick} disabled={!available || state.busy}>
          {state.busy ? 'Preparing\u2026' : 'Download resume'}
        </PrimaryButton>
      </Box>

      {/* The limit is stated BEFORE anyone hits it. A visitor who is refused on
          the fourth try and only then learns there was a cap has been tricked;
          one who was told up front has been informed. */}
      {available && limit ? (
        <Box
          component="p"
          sx={{
            m: 0,
            fontFamily: theme.typography.body2.fontFamily,
            fontSize: '0.85rem',
            color: theme.palette.text.secondary,
          }}
        >
          PDF{size ? `, ${size}` : ''}. Limited to {limit} downloads per visitor per day &mdash; if
          you have reached the limit, email me and I will send you a copy.
        </Box>
      ) : null}

      {!available ? (
        <Box component="p" sx={{ m: 0, fontSize: '0.85rem', color: theme.palette.text.secondary }}>
          No resume is posted right now. Please email me for a copy.
        </Box>
      ) : null}

      {state.message ? (
        <Box
          role="status"  // for screen readers
          component="p"
          sx={{
            m: 0,
            fontSize: '0.85rem',
            fontWeight: 600,
            color: state.failed ? theme.palette.error?.main ?? '#c0392b' : theme.palette.text.primary,
          }}
        >
          {state.message}
        </Box>
      ) : null}
    </Box>
  )
}
