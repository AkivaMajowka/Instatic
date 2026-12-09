/**
 * Workspace slice — where each editor panel sits and which panels are in use.
 *
 * Panels live in three zones (left sidebar, right sidebar, bottom drawer) or
 * float; see `@site/workspace` for the model. This slice stores the user's
 * layout: placement overrides, panel order, panels switched off in the Panel
 * Manager, which plugin panels are open, and the bottom drawer's height.
 * Built-in tools keep their own open flags (`explorerPanelOpen`, …) and
 * Properties its `propertiesPanelMode`/`propertiesPanel.collapsed`.
 *
 * It also holds the editor mode (Design / Code). Each mode has its own panel
 * layout: switching mode puts the current layout aside and brings back the
 * other mode's, or that mode's starting layout the first time.
 */
import type { EditorStoreSliceCreator } from '@site/store/types'
import type { StoredWorkspaceLayout } from '@admin/state/workspaceLayoutStorage'
import {
  EDITOR_MODE_LAYOUTS,
  selectSiteLayoutState,
  siteLayoutFromSelection,
  siteLayoutState,
} from '@site/layout/siteEditorLayoutPersistence'
import { pluginRuntime } from '@core/plugins/runtime'
import {
  BOTTOM_ZONE_DEFAULT_HEIGHT,
  clampBottomZoneHeight,
} from '@admin/state/workspaceLayout'
import {
  orderAfterMove,
  placementsFor,
  type EditorMode,
  type PanelPlacement,
  type PanelZone,
  type PluginPanelDefaults,
} from '@site/workspace/workspaceModel'

export interface WorkspaceSlice {
  /** Placement overrides by panel id; panels without one sit at their default. */
  panelPlacements: Record<string, PanelPlacement>
  /** Panel order once the user has moved panels. */
  panelOrder: string[]
  /** Panels switched off in the Panel Manager: hidden everywhere, rail included. */
  disabledPanels: string[]
  /** Open state of plugin panels the user opened or closed (others use `defaultOpen`). */
  pluginPanelOpen: Record<string, boolean>
  /** Height of the bottom drawer, in pixels. */
  bottomZoneHeight: number
  /**
   * Share of its zone each panel takes, as a flex weight (absent = 1). Panels
   * sharing a zone are resized against each other with the handles between
   * them.
   */
  panelSizes: Record<string, number>
  /**
   * Zones that open on hover: they take no space, and their panels slide in
   * over the canvas while the pointer is at the zone's edge or on them.
   */
  hoverZones: PanelZone[]
  /** The hover zone currently slid in, if any (not persisted). */
  revealedZone: PanelZone | null
  /** Design (the visual editor as it ships) or Code (hand-written HTML and CSS). */
  editorMode: EditorMode
  /** The layout each other mode had when the user switched away from it. */
  modeLayouts: Partial<Record<EditorMode, StoredWorkspaceLayout>>

  /**
   * Move a panel into `placement`, just before `beforeId` (a panel in that
   * zone) or after the zone's last panel. Placements a panel doesn't support
   * are ignored.
   */
  movePanel: (id: string, placement: PanelPlacement, beforeId?: string | null) => void
  /** Switch a panel on or off (the Panel Manager). */
  setPanelEnabled: (id: string, enabled: boolean) => void
  setPluginPanelOpen: (panelId: string, open: boolean) => void
  togglePluginPanel: (panelId: string) => void
  setBottomZoneHeight: (height: number) => void
  /** Set the flex weights of some panels (the two either side of a pane handle). */
  setPanelSizes: (sizes: Record<string, number>) => void
  /** Make a zone open on hover, or keep it open in place again. */
  setZoneOpensOnHover: (zone: PanelZone, onHover: boolean) => void
  /** Slide a hover zone in (or put it away with `null`). */
  setRevealedZone: (zone: PanelZone | null) => void
  /**
   * Switch the editor mode, swapping in that mode's panel layout. Entering
   * Code mode also leaves any custom context (style edits there go to the
   * base styles).
   */
  setEditorMode: (mode: EditorMode) => void
  /** Put the current mode's panels back where that mode starts (`EDITOR_MODE_LAYOUTS`). */
  resetModeLayout: () => void
}

declare module '@site/store/types' {
  interface EditorStore extends WorkspaceSlice {}
}

function pluginPanelDefaults(): PluginPanelDefaults[] {
  return pluginRuntime.getPanels()
}

/** Whether a plugin panel is open: the user's choice, else the panel's `defaultOpen`. */
export function isPluginPanelOpen(pluginPanelOpen: Record<string, boolean>, panel: PluginPanelDefaults): boolean {
  return pluginPanelOpen[panel.id] ?? panel.defaultOpen ?? false
}

export const createWorkspaceSlice: EditorStoreSliceCreator<WorkspaceSlice> = (set, get) => ({
  panelPlacements: {},
  panelOrder: [],
  disabledPanels: [],
  pluginPanelOpen: {},
  bottomZoneHeight: BOTTOM_ZONE_DEFAULT_HEIGHT,
  panelSizes: {},
  hoverZones: [],
  revealedZone: null,
  editorMode: 'design',
  modeLayouts: {},

  movePanel: (id, placement, beforeId = null) => {
    if (!placementsFor(id).includes(placement)) return
    const state = get()
    const order = orderAfterMove(state, pluginPanelDefaults(), id, placement, beforeId)
    set((draft) => {
      draft.panelOrder = order
      if (id === 'properties') draft.propertiesPanelMode = placement === 'floating' ? 'floating' : 'docked'
      else draft.panelPlacements[id] = placement
    })
  },

  setPanelEnabled: (id, enabled) => {
    if (get().disabledPanels.includes(id) !== enabled) return
    set((draft) => {
      draft.disabledPanels = enabled
        ? draft.disabledPanels.filter((panelId) => panelId !== id)
        : [...draft.disabledPanels, id]
    })
  },

  setPluginPanelOpen: (panelId, open) => {
    if (get().pluginPanelOpen[panelId] === open) return
    set((draft) => {
      draft.pluginPanelOpen[panelId] = open
    })
  },

  togglePluginPanel: (panelId) => {
    const panel = pluginRuntime.getPanel(panelId)
    const open = panel ? isPluginPanelOpen(get().pluginPanelOpen, panel) : Boolean(get().pluginPanelOpen[panelId])
    get().setPluginPanelOpen(panelId, !open)
  },

  setPanelSizes: (sizes) => {
    const current = get().panelSizes
    const changed = Object.entries(sizes).some(([id, size]) => !Object.is(current[id] ?? 1, size))
    if (!changed) return
    set((draft) => {
      for (const [id, size] of Object.entries(sizes)) {
        if (size === 1) delete draft.panelSizes[id]
        else draft.panelSizes[id] = Math.round(size * 1000) / 1000
      }
    })
  },

  setZoneOpensOnHover: (zone, onHover) => {
    if (get().hoverZones.includes(zone) === onHover) return
    set((draft) => {
      draft.hoverZones = onHover
        ? [...draft.hoverZones, zone]
        : draft.hoverZones.filter((hoverZone) => hoverZone !== zone)
      if (draft.revealedZone === zone) draft.revealedZone = null
    })
  },

  setRevealedZone: (zone) => {
    if (get().revealedZone === zone) return
    set({ revealedZone: zone })
  },

  setEditorMode: (mode) => {
    const state = get()
    if (state.editorMode === mode) return
    const leaving = siteLayoutFromSelection(selectSiteLayoutState(state))
    const layout = siteLayoutState(state, state.modeLayouts[mode] ?? EDITOR_MODE_LAYOUTS[mode])
    set((draft) => {
      Object.assign(draft, layout)
      draft.modeLayouts[draft.editorMode] = leaving
      delete draft.modeLayouts[mode]
      draft.editorMode = mode
      draft.revealedZone = null
      if (mode === 'code') draft.activeConditionId = null
    })
  },

  resetModeLayout: () => {
    const state = get()
    const layout = siteLayoutState(state, EDITOR_MODE_LAYOUTS[state.editorMode])
    set((draft) => {
      Object.assign(draft, layout)
      draft.bottomZoneHeight = BOTTOM_ZONE_DEFAULT_HEIGHT
      draft.revealedZone = null
    })
  },

  setBottomZoneHeight: (height) => {
    const next = clampBottomZoneHeight(height)
    if (Object.is(get().bottomZoneHeight, next)) return
    set({ bottomZoneHeight: next })
  },
})
