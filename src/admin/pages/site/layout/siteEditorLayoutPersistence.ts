import { rawReturn } from 'mutative'
import type { StoreApi, UseBoundStore } from 'zustand'
import type { EditorStore } from '@site/store/types'
import type { ExplorerPanelTab } from '@site/store/slices/uiSlice'
import { isToolPanelOpen } from '@site/store/slices/uiSlice'
import {
  readWorkspaceLayout,
  writeWorkspaceLayout,
  type PanelMode,
  type StoredWorkspaceLayout,
} from '@admin/state/workspaceLayoutStorage'
import {
  LEFT_SIDEBAR_DEFAULT_WIDTH,
  clampBottomZoneHeight,
  clampSidebarWidth,
} from '@admin/state/workspaceLayout'
import { isPanelPlacement, type PanelPlacement, type PanelZone, type ToolPanelId } from '@site/workspace/workspaceModel'

type EditorStoreApi = UseBoundStore<StoreApi<EditorStore>>

/**
 * The store values the site layout persists. Compared field by field
 * (`Object.is`), so every entry is a primitive or a store-owned reference.
 */
export type SiteLayoutSelection = readonly [
  explorerOpen: boolean,
  propertiesOpen: boolean,
  selectorsOpen: boolean,
  frameworkOpen: boolean,
  dependenciesOpen: boolean,
  codeEditorOpen: boolean,
  agentOpen: boolean,
  explorerTab: ExplorerPanelTab,
  propertiesMode: PanelMode,
  leftSidebarWidth: number,
  propertiesWidth: number,
  activeEditorFileId: string | null,
  panelPlacements: Record<string, PanelPlacement>,
  panelOrder: string[],
  disabledPanels: string[],
  pluginPanelOpen: Record<string, boolean>,
  bottomZoneHeight: number,
  panelSizes: Record<string, number>,
  hoverZones: PanelZone[],
]

const TOOL_PANEL_IDS: ToolPanelId[] = ['explorer', 'selectors', 'framework', 'dependencies', 'agent']

function boolOrCurrent(value: unknown, current: boolean): boolean {
  return typeof value === 'boolean' ? value : current
}

function finiteNumberOrCurrent(value: unknown, current: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : current
}

function explorerTab(value: unknown, current: ExplorerPanelTab): ExplorerPanelTab {
  return value === 'layers' || value === 'site' || value === 'code' || value === 'media' ? value : current
}

function propertiesMode(layout: StoredWorkspaceLayout, currentMode: PanelMode): PanelMode {
  const mode = layout.propertiesPanelMode
  return mode === 'floating' || mode === 'docked' ? mode : currentMode
}

function storedPlacements(value: Record<string, string> | undefined, current: Record<string, PanelPlacement>) {
  if (!value) return current
  const placements: Record<string, PanelPlacement> = {}
  for (const [id, placement] of Object.entries(value)) {
    if (isPanelPlacement(placement)) placements[id] = placement
  }
  return placements
}

function storedPanelSizes(value: Record<string, number> | undefined, current: Record<string, number>) {
  if (!value) return current
  const sizes: Record<string, number> = {}
  for (const [id, size] of Object.entries(value)) {
    if (Number.isFinite(size) && size > 0) sizes[id] = size
  }
  return sizes
}

function storedHoverZones(value: string[] | undefined, current: PanelZone[]): PanelZone[] {
  if (!value) return current
  return value.filter((zone): zone is PanelZone => zone === 'left' || zone === 'right' || zone === 'bottom')
}

export function selectSiteLayoutState(s: EditorStore): SiteLayoutSelection {
  return [
    s.explorerPanelOpen,
    !s.propertiesPanel.collapsed,
    s.selectorsPanelOpen,
    s.frameworkPanelOpen,
    s.dependenciesPanelOpen,
    s.codeEditorPanelOpen,
    s.isAgentOpen,
    s.explorerPanelTab,
    s.propertiesPanelMode,
    s.leftSidebarWidth,
    s.propertiesPanel.width,
    s.activeEditorFileId,
    s.panelPlacements,
    s.panelOrder,
    s.disabledPanels,
    s.pluginPanelOpen,
    s.bottomZoneHeight,
    s.panelSizes,
    s.hoverZones,
  ] as const
}

export function sameLayoutSelection<T extends readonly unknown[]>(a: T, b: T): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
}

export function siteLayoutFromSelection(selection: SiteLayoutSelection): StoredWorkspaceLayout {
  const [
    explorer, propertiesOpen, selectors, framework, dependencies, codeEditorOpen, agent,
    tab, mode, leftWidth, propertiesWidth, activeEditorFileId,
    panelPlacements, panelOrder, disabledPanels, pluginPanelOpen, bottomZoneHeight, panelSizes, hoverZones,
  ] = selection
  const open = { explorer, selectors, framework, dependencies, agent }
  return {
    leftWidth: clampSidebarWidth(leftWidth),
    rightWidth: propertiesWidth,
    rightOpen: propertiesOpen,
    explorerPanelTab: tab,
    activeEditorFileId,
    codeEditorPanelOpen: codeEditorOpen,
    propertiesPanelMode: mode,
    openToolPanels: TOOL_PANEL_IDS.filter((panel) => open[panel]),
    panelPlacements,
    panelOrder,
    disabledPanels,
    pluginPanelOpen,
    bottomZoneHeight: clampBottomZoneHeight(bottomZoneHeight),
    panelSizes,
    hoverZones,
  }
}

export function restoreStoredSiteEditorLayout(api: EditorStoreApi, layout: StoredWorkspaceLayout): void {
  // Read a plain snapshot, not the recipe's draft: stored arrays and records
  // fall back to the current values, and a draft reference returned through
  // `rawReturn` would be revoked once the recipe ends.
  const state = api.getState()
  const openTools = layout.openToolPanels
  const isOpen = (panel: ToolPanelId) => (openTools ? openTools.includes(panel) : isToolPanelOpen(state, panel))
  api.setState(() => {
    return rawReturn({
      propertiesPanel: {
        ...state.propertiesPanel,
        collapsed: !boolOrCurrent(layout.rightOpen, !state.propertiesPanel.collapsed),
        width: finiteNumberOrCurrent(layout.rightWidth, state.propertiesPanel.width),
      },
      propertiesPanelMode: propertiesMode(layout, state.propertiesPanelMode),
      leftSidebarWidth: clampSidebarWidth(finiteNumberOrCurrent(layout.leftWidth, state.leftSidebarWidth || LEFT_SIDEBAR_DEFAULT_WIDTH)),
      explorerPanelTab: explorerTab(layout.explorerPanelTab, state.explorerPanelTab),
      codeEditorPanelOpen: boolOrCurrent(layout.codeEditorPanelOpen, state.codeEditorPanelOpen),
      activeEditorFileId: layout.activeEditorFileId !== undefined ? layout.activeEditorFileId : state.activeEditorFileId,
      explorerPanelOpen: isOpen('explorer'),
      selectorsPanelOpen: isOpen('selectors'),
      frameworkPanelOpen: isOpen('framework'),
      dependenciesPanelOpen: isOpen('dependencies'),
      isAgentOpen: isOpen('agent'),
      panelPlacements: storedPlacements(layout.panelPlacements, state.panelPlacements),
      panelOrder: layout.panelOrder ?? state.panelOrder,
      disabledPanels: layout.disabledPanels ?? state.disabledPanels,
      pluginPanelOpen: layout.pluginPanelOpen ?? state.pluginPanelOpen,
      bottomZoneHeight: clampBottomZoneHeight(finiteNumberOrCurrent(layout.bottomZoneHeight, state.bottomZoneHeight)),
      panelSizes: storedPanelSizes(layout.panelSizes, state.panelSizes),
      hoverZones: storedHoverZones(layout.hoverZones, state.hoverZones),
    } satisfies Partial<EditorStore>)
  })
}

export function restorePersistedSiteEditorLayout(api: EditorStoreApi): void {
  restoreStoredSiteEditorLayout(api, readWorkspaceLayout('site'))
}

export function writeSiteEditorLayout(selection: SiteLayoutSelection): void {
  writeWorkspaceLayout('site', siteLayoutFromSelection(selection))
}
