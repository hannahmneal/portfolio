import { useTheme } from '@mui/material/styles'
import { PrimaryButton, SecondaryButton, GhostButton } from '../components/Buttons';
import { Box } from '@mui/material'
import { Window } from '../components/Window'
import ResumeIcon from '../components/Icons/ResumeIcon'

export default function About() {
  const theme = useTheme();

  return (
    <>
      <h1 style={{ font: theme.typography.h1.fontFamily }}>About</h1>
      <Box>
        <Window title="Title">
            <p>I am the content!</p>
            <PrimaryButton>Primary button</PrimaryButton>
            <SecondaryButton>Secondary button</SecondaryButton>
            <GhostButton>Ghost button</GhostButton>
            <PrimaryButton disabled>"I'm disabled" primary button</PrimaryButton>
            <SecondaryButton disabled>"I'm disabled" secondary button</SecondaryButton>
            <GhostButton disabled>"I'm disabled" ghost button</GhostButton>
        </Window>
        <Window title="Resume">
          <Box sx={{
            display: 'flex',
            justifyContent: 'flex-start',
            margin: theme.custom.icon.margin,
          }}>
            <ResumeIcon size={60} />
          </Box>
        </Window>
      </Box>
    </>
  )
}
