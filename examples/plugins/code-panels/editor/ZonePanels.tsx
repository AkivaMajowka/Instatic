/**
 * The three views as separate workspace panels, for editors with workspace
 * zones: by default they sit side by side in the bottom drawer and appear
 * while an element is selected, and each can be moved or switched off on its
 * own from the editor's panel controls.
 */
import { CssTab } from './CssTab'
import { HtmlTab } from './HtmlTab'
import { JsTab } from './JsTab'
import { pickClassByName, usePickedRuleId } from './pickedRule'

export function HtmlPanel() {
  return (
    <div className="icp-panel">
      <HtmlTab onClassClick={pickClassByName} />
    </div>
  )
}

export function CssPanel() {
  const pickedRuleId = usePickedRuleId()
  return (
    <div className="icp-panel">
      <CssTab pickedRuleId={pickedRuleId} chipsInHeader />
    </div>
  )
}

export function JsPanel() {
  return (
    <div className="icp-panel">
      <JsTab />
    </div>
  )
}
