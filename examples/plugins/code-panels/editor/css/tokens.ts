/**
 * Design-token choices for the CSS quick actions, from the site's framework
 * settings via the same describer the AI agent uses — so the strip only ever
 * offers variables the published stylesheet actually defines.
 */
import { describeFrameworkTokens, type FrameworkGenerationSettings } from '@core/framework'

export interface TokenOption {
  label: string
  value: string
}

export interface TokenChoices {
  spacing: TokenOption[]
  fontSize: TokenOption[]
  color: TokenOption[]
}

/** Plain values offered when the site has no tokens of a kind. */
const FALLBACK_SPACING = ['0.5rem', '1rem', '1.5rem', '2rem', '3rem'].map((value) => ({ label: value, value }))
const FALLBACK_FONT_SIZE = ['0.875rem', '1rem', '1.25rem', '1.5rem', '2rem', '3rem'].map((value) => ({ label: value, value }))

export function tokenChoices(framework: FrameworkGenerationSettings | null | undefined): TokenChoices {
  const digest = describeFrameworkTokens(framework)
  const steps = (groups: typeof digest.spacing) =>
    groups.flatMap((group) => group.steps.map((step) => ({ label: step.cssVar.slice(2), value: step.ref })))
  const spacing = steps(digest.spacing)
  const fontSize = steps(digest.typography)
  return {
    spacing: spacing.length > 0 ? spacing : FALLBACK_SPACING,
    fontSize: fontSize.length > 0 ? fontSize : FALLBACK_FONT_SIZE,
    color: digest.colors.map((color) => ({ label: color.slug, value: color.ref })),
  }
}
