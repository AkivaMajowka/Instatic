/**
 * The workflow switches, always at the top of the Code panel: which code
 * views to show, and whether the visual Properties panel appears. The same
 * toggles are ⌘K commands ("Toggle HTML code view", "Toggle visual style
 * panel"). Compact switch chips: the host's plugin `Switch` is a full form row.
 */
import { CODE_VIEWS, toggleView, toggleVisualPanel, usePreferences } from './preferences'

function ToggleChip({ label, ariaLabel, checked, onToggle }: {
  label: string
  ariaLabel: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel} className="icp-toggle" onClick={onToggle}>
      <span className="icp-toggle-dot" aria-hidden="true" />
      {label}
    </button>
  )
}

export function ViewToggles() {
  const preferences = usePreferences()
  return (
    <div className="icp-row icp-wrap icp-toggles" role="group" aria-label="Code panel views">
      {CODE_VIEWS.map((view) => (
        <ToggleChip
          key={view.value}
          label={view.label}
          ariaLabel={`Show ${view.label} view`}
          checked={preferences.views[view.value]}
          onToggle={() => toggleView(view.value)}
        />
      ))}
      <span className="icp-spacer" />
      <ToggleChip
        label="Visual panel"
        ariaLabel="Show visual style panel"
        checked={preferences.visualPanel}
        onToggle={() => toggleVisualPanel()}
      />
    </div>
  )
}
