/**
 * Ask the CSS view to take focus with the caret in a rule, ready to type —
 * after a class is added from the command bar, the author's next step is
 * writing its CSS.
 */
let pendingRuleId: string | null = null
const listeners = new Set<() => void>()

export function requestCssEditorFocus(ruleId: string): void {
  pendingRuleId = ruleId
  for (const listener of listeners) listener()
}

/** The rule a focus request is waiting for, if any. */
export function pendingCssFocus(): string | null {
  return pendingRuleId
}

export function clearCssFocusRequest(): void {
  pendingRuleId = null
}

export function subscribeCssFocus(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
