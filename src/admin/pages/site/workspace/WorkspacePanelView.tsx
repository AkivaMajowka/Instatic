/**
 * Renders one workspace panel by id, wired to its place in the workspace:
 * the header grip moves it (drag between zones, or the placement menu).
 */
import { lazy, Suspense } from 'react'
import { AgentStoreProvider } from '@admin/ai/AgentStoreContext'
import type { PanelDock } from '@admin/shared/Panel'
import type { PanelDragHandleProps } from '@admin/shared/PanelHeader'
import { DependenciesPanel } from '@site/panels/DependenciesPanel'
import { ExplorerPanel } from '@site/panels/ExplorerPanel'
import { FrameworkPanel } from '@site/panels/FrameworkPanel'
import { PluginEditorPanel } from '@site/panels/PluginEditorPanel'
import { PropertiesPanel } from '@site/panels/PropertiesPanel'
import { SelectorsPanel } from '@site/panels/SelectorsPanel'
import { useEditorStore } from '@site/store/store'
import { startPanelGripPress } from './panelDrag'
import { useDockHoverOption } from './useHoverZone'
import { useWorkspaceAccess } from './workspaceContext'
import type { WorkspacePanelEntry } from './workspacePanels'

// The AI Assistant reads the site editor store through its provider. Passed as
// a store value (not called), so it's held under a non-hook name.
const siteAgentStore = useEditorStore

const AgentPanel = lazy(() =>
  import('@site/panels/AgentPanel').then((module) => ({ default: module.AgentPanel })),
)

interface WorkspacePanelViewProps {
  entry: WorkspacePanelEntry
  /** Header drag for a floating window. */
  dragHandleProps?: PanelDragHandleProps
}

export function WorkspacePanelView({ entry, dragHandleProps }: WorkspacePanelViewProps) {
  const access = useWorkspaceAccess()
  const movePanel = useEditorStore((s) => s.movePanel)
  const hoverOption = useDockHoverOption(entry.placement)
  const dock: PanelDock = {
    ...hoverOption,
    placement: entry.placement,
    placements: entry.placements,
    onMove: (placement) => movePanel(entry.id, placement),
    onGripPointerDown: (event) => startPanelGripPress(event, {
      id: entry.id,
      label: entry.label,
      placements: entry.placements.filter((placement) => placement !== 'floating'),
    }),
  }
  const props = { dock, dragHandleProps }

  if (entry.plugin) return <PluginEditorPanel panelId={entry.plugin.id} {...props} />
  switch (entry.id) {
    case 'explorer':
      return <ExplorerPanel editable={access.editable} {...props} />
    case 'framework':
      return <FrameworkPanel {...props} />
    case 'selectors':
      return <SelectorsPanel {...props} />
    case 'dependencies':
      return <DependenciesPanel {...props} />
    case 'agent':
      return (
        <AgentStoreProvider store={siteAgentStore}>
          <Suspense fallback={null}>
            <AgentPanel variant="docked" {...props} />
          </Suspense>
        </AgentStoreProvider>
      )
    case 'properties':
      // Properties builds its own header grip (right sidebar or floating).
      return <PropertiesPanel variant="docked" />
    default:
      return null
  }
}
