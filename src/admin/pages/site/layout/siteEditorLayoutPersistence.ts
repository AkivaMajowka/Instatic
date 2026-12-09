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
import {
  isEditorMode,
  isPanelPlacement,
  type EditorMode,
  type PanelPlacement,
  type PanelZone,
  type ToolPanelId,
} from '@site/workspace/workspaceModel'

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
  editorMode: EditorMode,
  modeLayouts: Partial<Record<EditorMode, StoredWorkspaceLayout>>,
]

/**
 * Where each mode's panels start before the user has arranged them. Design is
 * the editor as it ships; Code docks Explorer above Properties on the right,
 * leaving the bottom drawer to code panels. Sidebar widths aren't set, so a
 * mode starts at the widths in use.
 */
export const EDITOR_MODE_LAYOUTS: Record<EditorMode, StoredWorkspaceLayout> = {
  design: {
    rightOpen: true,
    explorerPanelTab: 'layers',
    propertiesPanelMode: 'docked',
    openToolPanels: ['explorer'],
    panelPlacements: {},
    panelOrder: [],
    disabledPanels: [],
    pluginPanelOpen: {},
    panelSizes: {},
    hoverZones: [],
  },
  code: {
    rightOpen: true,
    explorerPanelTab: 'layers',
    propertiesPanelMode: 'docked',
    openToolPanels: ['explorer'],
    panelPlacements: { explorer: 'right' },
    panelOrder: ['explorer', 'properties'],
    disabledPanels: [],
    pluginPanelOpen: {},
    panelSizes: {},
    hoverZones: [],
  },
}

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
    s.editorMode,
    s.modeLayouts,
  ] as const
}

export function sameLayoutSelection<T extends readonly unknown[]>(a: T, b: T): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
}

/** The current mode's panel layout (without the mode itself or the other modes' layouts). */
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

function storedModeLayouts(value: Record<string, StoredWorkspaceLayout> | undefined) {
  const layouts: Partial<Record<EditorMode, StoredWorkspaceLayout>> = {}
  for (const [mode, layout] of Object.entries(value ?? {})) {
    if (isEditorMode(mode)) layouts[mode] = layout
  }
  return layouts
}

/**
 * The store values for a stored panel layout. Fields the layout doesn't set
 * keep their value in `state`, which must be a plain snapshot — not a recipe
 * draft, whose references are revoked once the recipe ends.
 */
export function siteLayoutState(state: EditorStore, layout: StoredWorkspaceLayout) {
  const openTools = layout.openToolPanels
  const isOpen = (panel: ToolPanelId) => (openTools ? openTools.includes(panel) : isToolPanelOpen(state, panel))
  return {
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
  } satisfies Partial<EditorStore>
}

export function restoreStoredSiteEditorLayout(api: EditorStoreApi, layout: StoredWorkspaceLayout): void {
  const state = api.getState()
  api.setState(() => rawReturn({
    ...siteLayoutState(state, layout),
    editorMode: isEditorMode(layout.editorMode) ? layout.editorMode : state.editorMode,
    modeLayouts: layout.modeLayouts ? storedModeLayouts(layout.modeLayouts) : state.modeLayouts,
  } satisfies Partial<EditorStore>))
}

export function restorePersistedSiteEditorLayout(api: EditorStoreApi): void {
  restoreStoredSiteEditorLayout(api, readWorkspaceLayout('site'))
}

export function writeSiteEditorLayout(selection: SiteLayoutSelection): void {
  const [editorMode, modeLayouts] = [selection[19], selection[20]]
  writeWorkspaceLayout('site', { ...siteLayoutFromSelection(selection), editorMode, modeLayouts })
}
