/**
 * At runtime the plugin's bare imports resolve to the host shims in
 * `public/runtime/`, which export only part of each package. Other tests
 * resolve the full npm packages, so a missing export would pass them and then
 * stop the plugin from loading in the editor. This checks the shims directly.
 */
import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SHIMS: Record<string, string> = {
  'react': 'react.js',
  'react-dom': 'react-dom.js',
  '@instatic/host-ui': 'host-ui.js',
  '@instatic/host-hooks': 'host-hooks.js',
}

const RUNTIME_DIR = join(import.meta.dir, '../../../../public/runtime')

function shimExports(file: string): Set<string> {
  const source = readFileSync(join(RUNTIME_DIR, file), 'utf8')
  return new Set([...source.matchAll(/^export (?:const|function|async function) (\w+)/gm)].map((m) => m[1]))
}

function pluginSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return pluginSources(path)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
  })
}

describe('host runtime compatibility', () => {
  it('imports only values the host shims export', () => {
    const missing: string[] = []
    for (const file of pluginSources(import.meta.dir)) {
      const source = readFileSync(file, 'utf8')
      for (const [, names, specifier] of source.matchAll(/^import \{([^}]*)\} from '([^']+)'/gm)) {
        if (!(specifier in SHIMS)) continue
        const exported = shimExports(SHIMS[specifier])
        for (const raw of names.split(',')) {
          const name = raw.trim()
          if (!name || name.startsWith('type ')) continue
          const imported = name.split(' as ')[0]
          if (!exported.has(imported)) missing.push(`${file}: ${imported} from ${specifier}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})
