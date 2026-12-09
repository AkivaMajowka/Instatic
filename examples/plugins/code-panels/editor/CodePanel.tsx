/**
 * The combined Code panel, for editors without workspace zones (an editor
 * with zones gets HTML, CSS and JS as separate panels, see `ZonePanels.tsx`).
 * It adapts to the space it gets: narrow (docked in the sidebar) it shows one
 * view at a time behind tabs; wide (undocked and stretched) it lays the views
 * out side by side.
 */
import { useEffect, useRef, useState } from 'react'
import { EmptyState, SegmentedControl } from '@instatic/host-ui'
import { CssTab } from './CssTab'
import { HtmlTab } from './HtmlTab'
import { JsTab } from './JsTab'
import { pickClassByName, usePickedRuleId } from './pickedRule'
import { CODE_VIEWS, usePreferences, type CodeView } from './preferences'
import { ViewToggles } from './ViewToggles'

/** Panel width at which the three views go side by side. */
const COLUMNS_MIN_WIDTH = 760

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

export function CodePanel() {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const width = useWidth(panelRef)
  const [view, setView] = useState<CodeView>('css')
  const pickedRuleId = usePickedRuleId()
  const { views } = usePreferences()
  const enabled = CODE_VIEWS.filter((option) => views[option.value])
  const columns = width >= COLUMNS_MIN_WIDTH && enabled.length > 1
  // The chosen tab may have been switched off: show the first enabled view.
  const activeView = views[view] ? view : enabled[0]?.value ?? null

  const openClass = (className: string) => {
    if (pickClassByName(className) && views.css) setView('css')
  }

  const content: Record<CodeView, React.ReactNode> = {
    html: <HtmlTab onClassClick={openClass} />,
    css: <CssTab pickedRuleId={pickedRuleId} />,
    js: <JsTab />,
  }

  return (
    <div ref={panelRef} className="icp-panel" data-layout={columns ? 'columns' : 'tabs'}>
      <ViewToggles />
      {enabled.length === 0 ? (
        <EmptyState title="All code views are off" body="Switch on HTML, CSS or JS above." />
      ) : columns ? (
        <div className="icp-columns" style={{ '--icp-columns': enabled.length } as React.CSSProperties}>
          {enabled.map((option) => (
            <section key={option.value} className="icp-column" aria-label={option.label}>
              <h3 className="icp-column-title">{option.label}</h3>
              {content[option.value]}
            </section>
          ))}
        </div>
      ) : (
        <>
          {enabled.length > 1 && activeView && (
            <SegmentedControl
              value={activeView}
              options={enabled}
              onChange={setView}
              size="sm"
              fullWidth
              activeSurface="recessed"
              aria-label="Code view"
            />
          )}
          {activeView && content[activeView]}
        </>
      )}
    </div>
  )
}
