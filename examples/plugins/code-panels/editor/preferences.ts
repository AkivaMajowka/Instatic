/**
 * Per-browser preferences for the code-first workflow: which code views the
 * Code panel shows, and whether the host's visual Properties panel appears at
 * all. Stored in localStorage (a personal working style, not a site setting)
 * and shared across tabs through the `storage` event.
 */
import { useSyncExternalStore } from 'react'
import { Type, type Static } from '@core/utils/typeboxHelpers'
import { parseJsonWithFallback } from '@core/utils/jsonValidate'

const STORAGE_KEY = 'instatic.code-panels.preferences'

export type CodeView = 'html' | 'css' | 'js'

export const CODE_VIEWS: ReadonlyArray<{ value: CodeView; label: string }> = [
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'js', label: 'JS' },
]

const PreferencesSchema = Type.Object({
  views: Type.Object({ html: Type.Boolean(), css: Type.Boolean(), js: Type.Boolean() }),
  /** Show the host's visual Properties (style) panel when an element is selected. */
  visualPanel: Type.Boolean(),
})

export type Preferences = Static<typeof PreferencesSchema>

const DEFAULTS: Preferences = { views: { html: true, css: true, js: true }, visualPanel: true }

const listeners = new Set<() => void>()
let current: Preferences | null = null

function load(): Preferences {
  try {
    return parseJsonWithFallback(localStorage.getItem(STORAGE_KEY), PreferencesSchema, DEFAULTS)
  } catch (_err) {
    // Storage blocked (privacy mode): fall back to defaults for this session.
    return DEFAULTS
  }
}

export function getPreferences(): Preferences {
  current ??= load()
  return current
}

function emit(): void {
  for (const listener of listeners) listener()
}

export function setPreferences(update: (prev: Preferences) => Preferences): void {
  current = update(getPreferences())
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch (_err) {
    // Storage blocked: the preference still applies for this session.
  }
  emit()
}

export function toggleView(view: CodeView): boolean {
  let next = false
  setPreferences((prev) => {
    next = !prev.views[view]
    return { ...prev, views: { ...prev.views, [view]: next } }
  })
  return next
}

export function toggleVisualPanel(): boolean {
  let next = false
  setPreferences((prev) => {
    next = !prev.visualPanel
    return { ...prev, visualPanel: next }
  })
  return next
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return
    current = load()
    emit()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, getPreferences, getPreferences)
}

/** Test seam: forget the cached value so the next read comes from storage. */
export function resetPreferencesCache(): void {
  current = null
}
