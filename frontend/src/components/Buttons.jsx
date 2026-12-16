import { styled } from '@mui/material/styles'

import { MoonIcon, SunIcon } from '../components/Icons/ThemeIcons'
import { useAppTheme } from '../theme'

// Selectors shared by every variant, so overrides in `sx` use the exact same keys.
const HOVER = '&:hover:not(:disabled)'
const PRESSED = '&:active:not(:disabled), &[aria-pressed="true"]:not(:disabled)'
const DISABLED = '&:disabled'

const BaseButtonStyles = styled('button')(({ theme }) => {
    const { button } = theme.custom
    return {
        fontFamily: theme.typography.button.fontFamily,
        fontWeight: theme.typography.button.fontWeight,
        fontSize: theme.typography.button.fontSize,
        minHeight: 44,
        padding: '0 14px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        borderRadius: 7,
        border: `1px solid ${button.border}`,
        backgroundColor: button.bg,
        color: button.text,
        cursor: 'pointer',
        textDecoration: 'none', // for the <a> form; GhostButton re-adds its underline
        textAlign: 'center',
        [HOVER]: { filter: 'brightness(1.12)' },
        [PRESSED]: {
            backgroundColor: button.pressedBg,
            color: button.pressedText,
            boxShadow: button.pressedShadow,
        },
        [DISABLED]: {
            border: button.disabledBorder,
            backgroundColor: button.disabledBg,
            color: button.disabledText,
            boxShadow: 'none',
            cursor: 'not-allowed',
        },
    }
})

function ButtonBase({
    icon = null,
    pressed,
    children = null,
    href,
    target,
    rel,
    ...props
}) {
    // 👇🏻 An `href` turns the button into a real link, so it keeps middle-click,
    // "open in new tab", and the status-bar preview that a click handler loses.
    const isLink = Boolean(href)
    const opensNewTab = target === '_blank'

    return (
        <BaseButtonStyles
            // `as` is emotion's element swap. `styled('button')` has no `component` prop.
            as={isLink ? 'a' : undefined}
            // `type` belongs to <button> only.
            type={isLink ? undefined : 'button'}
            href={href}
            target={target}
            // 👇🏻 Without `noopener`, the opened page can reach back through
            // `window.opener` and redirect this tab. `noreferrer` also hides the
            // referring URL. Set here so no caller can forget it.
            rel={rel ?? (opensNewTab ? 'noopener noreferrer' : undefined)}
            aria-pressed={pressed}  // `aria-pressed={false}` would make screen readers announce a toggle button.
            {...props}
        >
            {icon}
            {children}
        </BaseButtonStyles>
    )
}

export function PrimaryButton(props) {
    return (
        <ButtonBase
            {...props}
            sx={(theme) => ({
                margin: '1rem',
                backgroundColor: theme.palette.primary.main,
                color: theme.palette.primary.contrastText,
                boxShadow: theme.palette.primary.buttonShadow,
                [PRESSED]: {
                    backgroundColor: theme.custom.button.pressedBg,
                    color: theme.custom.button.pressedText,
                    boxShadow: theme.custom.button.pressedShadow,
                },
            })}
        />
    )
}

export function SecondaryButton(props) {
    return (
        <ButtonBase
            {...props}
            sx={(theme) => {
                const { button } = theme.custom
                return {
                    margin: '1rem',
                    boxShadow: theme.palette.secondary.buttonShadow,
                    [DISABLED]: {
                        color: button.buttonPressedBg
                    }
                }
            }}
        />
    )
}

export function GhostButton(props) {
    return (
        <ButtonBase
            {...props}
            sx={(theme) => {
                const { button, hoverInvert } = theme.custom
                    return {
                        margin: '1rem',
                        border: '1px solid transparent', // overrides the browser border, keeps the size
                        backgroundColor: 'transparent',
                        boxShadow: 'none',
                        textDecoration: 'underline',
                        textDecorationThickness: '2px',
                        textUnderlineOffset: '4px',
                        [HOVER]: {
                            filter: 'none',
                            textDecoration: 'none',
                            backgroundColor: hoverInvert.bg,
                            color: hoverInvert.text,
                        },
                        [PRESSED]: {
                            textDecoration: 'none',
                            backgroundColor: hoverInvert.bg,
                            color: hoverInvert.text,
                            boxShadow: 'none',
                        },
                        [DISABLED]: {
                            borderColor: 'transparent',
                            backgroundColor: 'transparent',
                            color: button.ghostDisabled,
                            textDecoration: 'underline',
                            textDecorationThickness: '2px',
                        },
                    }
            }}
        />
    )
}

export function ThemeButton() {
    const { colorMode, toggleMode } = useAppTheme()
    const isDark = colorMode === 'dark'

    return (
        <ButtonBase
            sx={(theme) => {
                return {
                    boxShadow: theme.palette.secondary.buttonShadow,
                }
            }}
            onClick={toggleMode}
            pressed={isDark}
            icon={isDark ? <SunIcon /> : <MoonIcon />}
        >
            {isDark ? 'Light mode' : 'Dark mode'}
        </ButtonBase>
    )
}