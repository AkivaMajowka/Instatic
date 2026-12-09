import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { lazy, Suspense } from 'react'
import { CanvasRoot } from '@admin/pages/site/canvas'
import { CodeEditorPanel, CodeEditorSkeleton } from '@admin/pages/site/code-editor'
import { useActiveLivePath } from '@admin/pages/site/hooks/useActiveLivePath'
import { usePluginLoopSources } from '@site/hooks/usePluginLoopSources'
import { useAutoResolveDependencies } from '@admin/pages/site/hooks/useAutoResolveDependencies'
import { useBindPluginFragmentsApi } from '@admin/modals/InsertFragment/useBindPluginFragmentsApi'
import { LayoutNameDialog } from '@admin/pages/site/dialogs/LayoutNameDialog'
import { PropertiesPanel } from '@admin/pages/site/panels/PropertiesPanel'
import { LeftSidebar } from '@admin/pages/site/sidebars/LeftSidebar'
import { BottomZone } from '@admin/pages/site/sidebars/BottomZone'
import {
  FloatingWorkspacePanels,
  PanelDragLayer,
  WorkspaceAccessContext,
  useZoneTakesSpace,
  useZoneOpen,
  usePanelRevealRequests,
  type WorkspaceAccess,
} from '@site/workspace'
import { FrameworkChangeConfirmProvider } from '@admin/shared/dialogs/FrameworkChangeConfirmDialog'
import { VCDeletionConfirmProvider } from '@admin/shared/dialogs/VCDeletionConfirmDialog'
import { RuntimeDiagnosticsContext } from '@site/diagnostics'
import { summarizeRuntimeDiagnostics } from '@core/site-runtime'
import { RightSidebar } from '@admin/pages/site/sidebars/RightSidebar'
import { useMobileViewport } from '@admin/lib/mobileViewport'
import { useEditorStore } from '@admin/pages/site/store/store'
import { useNarrowEditorChrome } from '@site/layout/responsiveChrome'
import { Dialog } from '@ui/components/Dialog'
import { Button } from '@ui/components/Button'
import { cn } from '@ui/cn'
import styles from './AdminCanvasLayout.module.css'
import type { RuntimeScriptValidationState } from '@admin/pages/site/hooks/useRuntimeScriptDiagnostics'

// Register the editor-only runtime graph from the lazy body, not the route
// shell. The toolbar/chrome can paint without block definitions or loop
// sources; CanvasRoot and PropertiesPanel need them.
import '@modules/base'
import '@core/loops/sources'

const ImportHtmlModal = lazy(() =>
  import('@admin/modals/ImportHtml').then((m) => ({ default: m.ImportHtmlModal })),
)
const InsertFragmentModal = lazy(() =>
  import('@admin/modals/InsertFragment').then((m) => ({ default: m.InsertFragmentModal })),
)

interface AdminCanvasEditorBodyProps {
  canEditDraftSite: boolean
  canSaveSite: boolean
  canUseAiChat: boolean
  loadError: string | null
  runtimeValidation: RuntimeScriptValidationState
}

export function AdminCanvasEditorBody({
  canEditDraftSite,
  canSaveSite,
  canUseAiChat,
  loadError,
  runtimeValidation,
}: AdminCanvasEditorBodyProps) {
  // Keep `siteRuntime.dependencyLock` in lockstep with `packageJson` while
  // the editor body is open.
  useAutoResolveDependencies()
  // Own the toolbar's "Open live page" target. Resolves templates to the
  // page / post they're previewed against (templates have no routable slug of
  // their own); lives here, in the lazy body, so the CMS fetch it needs for
  // postTypes templates stays out of the admin-shell bundle.
  useActiveLivePath()
  // Plugins' loop sources for the Loop module's picker and the canvas.
  usePluginLoopSources()
  // Plugins with `editor.fragments` insert into the document open here, for
  // a user who can edit the draft site.
  useBindPluginFragmentsApi(canEditDraftSite)

  const phone = useMobileViewport()
  const importHtmlModalOpen = useEditorStore((s) => s.importHtmlModalOpen)
  const insertFragmentModalOpen = useEditorStore((s) => s.insertFragmentModalOpen)
  const access: WorkspaceAccess = { editable: canEditDraftSite, canUseAiChat, canSaveSite, phone }

  // Site Explorer organization hooks into this outer DndContext. DomPanel has
  // its own nested DndContext for DOM tree reordering, isolated by dnd-kit.
  const canvasDndSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
  )

  // One summary per build, shared by the publish gate and the Explorer rows.
  const diagnosticsSummary = summarizeRuntimeDiagnostics(runtimeValidation.diagnostics)

  return (
    <RuntimeDiagnosticsContext.Provider value={diagnosticsSummary}>
      {/* ── Canvas + floating overlay panels ──────────────────────────────── */}
      {/*
        position: relative makes this the containing block for absolutely
        positioned panels (Guideline #356 / Task #358 / Architect #504).
        flex is kept so CanvasRoot's flex:1 fills the full width.
        DndContext wraps the full editor body so SiteExplorerPanel rows can be
        reordered across sections and folders.
        DomPanel has its own nested DndContext for tree-node reordering — that
        context is isolated; nested DndContexts are fully supported by dnd-kit.
      */}
      <DndContext sensors={canvasDndSensors} collisionDetection={pointerWithin}>
        <WorkspaceAccessContext value={access}>
          <FrameworkChangeConfirmProvider>
            <VCDeletionConfirmProvider>
              <EditorWorkspace
                canEditDraftSite={canEditDraftSite}
                canSaveSite={canSaveSite}
                canUseAiChat={canUseAiChat}
                loadError={loadError}
              />
            </VCDeletionConfirmProvider>
          </FrameworkChangeConfirmProvider>
        </WorkspaceAccessContext>
      </DndContext>

      {/* Code editor/media preview: viewport overlay, not constrained by the
          canvas stage. The panel itself is small chrome; the heavy CodeMirror
          6 bundle (~600 kB) is lazy-loaded inside the panel only when the
          user opens a text file. */}
      <CodeEditorPanel runtimeValidation={runtimeValidation} />

      {/* Naming step for "Save as layout" / saved-layout rename. Renders null
          until a layoutNameDialogRequest is set on the ui slice. */}
      <LayoutNameDialog />

      {/* Import HTML modal — opens from Spotlight or right-click "Paste HTML here…".
          The modal implementation is rarely used and pulls in the importer,
          tree preview, and HTML editor, so keep it behind this open-state
          lazy boundary. */}
      {importHtmlModalOpen && (
        <Suspense fallback={<ImportHtmlModalLoading />}>
          <ImportHtmlModal />
        </Suspense>
      )}

      {/* Insert fragment dialog — opens from Spotlight "Insert fragment from
          file…". Its chunk carries the zip reader and the fragment planner. */}
      {insertFragmentModalOpen && (
        <Suspense fallback={null}>
          <InsertFragmentModal />
        </Suspense>
      )}
    </RuntimeDiagnosticsContext.Provider>
  )
}

/**
 * The editor workspace: the left zone (with the rail), the canvas with the
 * bottom drawer under it, the right zone, and floating panels. Each zone
 * takes space only while it has a panel showing.
 */
function EditorWorkspace({
  canEditDraftSite,
  canSaveSite,
  canUseAiChat,
  loadError,
}: Pick<AdminCanvasEditorBodyProps, 'canEditDraftSite' | 'canSaveSite' | 'canUseAiChat' | 'loadError'>) {
  const phone = useMobileViewport()
  const narrowChrome = useNarrowEditorChrome()
  usePanelRevealRequests()
  // Space-taking zones only: a zone set to open on hover overlays the canvas.
  const rightOpen = useZoneTakesSpace('right')
  const bottomOpen = useZoneTakesSpace('bottom')
  // Edges whose zone opens on hover keep a thin gutter for the reveal strip,
  // so the strip never sits on top of canvas controls (the live frame's
  // resize handles).
  const hoverZones = useEditorStore((s) => s.hoverZones)
  const leftZoneOpen = useZoneOpen('left')
  const rightZoneOpen = useZoneOpen('right')
  const bottomZoneOpen = useZoneOpen('bottom')
  const hoverEdge = (zone: 'left' | 'right' | 'bottom', open: boolean) =>
    open && hoverZones.includes(zone) ? 'true' : undefined
  const propertiesFloating = useEditorStore((s) => s.propertiesPanelMode === 'floating')
  const propertiesEnabled = useEditorStore((s) => !s.disabledPanels.includes('properties'))

  return (
    <div className={styles.editorBody}>
      <LeftSidebar
        workspace="site"
        editable={canEditDraftSite}
        canUseAiChat={canUseAiChat}
        railOnly={rightOpen && narrowChrome && !phone}
      />
      <div
        className={cn(styles.canvasStage, rightOpen && styles.canvasStageRightSidebarOpen)}
        data-right-sidebar-expanded={rightOpen ? 'true' : 'false'}
        data-bottom-zone-open={bottomOpen ? 'true' : undefined}
        data-hover-left={hoverEdge('left', leftZoneOpen)}
        data-hover-right={hoverEdge('right', rightZoneOpen)}
        data-hover-bottom={hoverEdge('bottom', bottomZoneOpen)}
      >
        <div className={styles.canvasContent} key="site">
          {loadError ? (
            <SiteEditorLoadError message={loadError} />
          ) : (
            <CanvasRoot editable={canEditDraftSite} />
          )}
          {/* Properties can float over the canvas instead of sitting in a zone. */}
          {canSaveSite && propertiesEnabled && propertiesFloating && !phone && <PropertiesPanel variant="floating" />}
        </div>
        <BottomZone />
      </div>
      <RightSidebar />
      <FloatingWorkspacePanels />
      <PanelDragLayer />
    </div>
  )
}

function ImportHtmlModalLoading() {
  const closeModal = useEditorStore((s) => s.closeImportHtmlModal)

  return (
    <Dialog
      open={true}
      onClose={closeModal}
      title="Import HTML"
      eyebrow="Instatic"
      size="lg"
      className={styles.importHtmlLoadingDialog}
      bodyClassName={styles.importHtmlLoadingBody}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={closeModal}>
            Cancel
          </Button>
          <Button variant="primary" type="button" disabled>
            Insert
          </Button>
        </>
      }
    >
      <div className={styles.importHtmlLoadingColumns}>
        <section className={styles.importHtmlLoadingPreviewColumn} aria-label="Tree preview">
          <div className={styles.importHtmlLoadingColumnHeader}>
            <h3 className={styles.importHtmlLoadingColumnTitle}>Tree preview</h3>
          </div>
          <div className={styles.importHtmlPreviewSkeleton} aria-hidden="true">
            <span className={styles.importHtmlPreviewSkeletonSummary} />
            <span className={styles.importHtmlPreviewSkeletonRow} />
            <span className={styles.importHtmlPreviewSkeletonRowIndented} />
            <span className={styles.importHtmlPreviewSkeletonRowIndented} />
          </div>
        </section>

        <section className={styles.importHtmlLoadingEditorColumn} aria-label="HTML source">
          <div className={styles.importHtmlLoadingColumnHeader}>
            <h3 className={styles.importHtmlLoadingColumnTitle}>HTML</h3>
          </div>
          <div className={styles.importHtmlEditorSkeleton}>
            <CodeEditorSkeleton />
          </div>
        </section>
      </div>
    </Dialog>
  )
}

function SiteEditorLoadError({ message }: { message: string }) {
  return (
    <section className={styles.canvasBootstrapError} role="alert">
      <h1>Could not load CMS site</h1>
      <p>{message}</p>
    </section>
  )
}
