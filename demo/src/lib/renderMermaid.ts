/**
 * Meso demo Mermaid renderer for ArtifactPanel / MessageList.
 * Returns an SVG string; theme colors follow the live Meso session tokens.
 * Mermaid is loaded on first use (code-split) so the main demo bundle stays lean.
 */

import type mermaidApi from 'mermaid'

type Mermaid = typeof mermaidApi

let mermaidPromise: Promise<Mermaid> | null = null
let initialized = false
let initThemeKey = ''

function readVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  try {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
  } catch {
    return fallback
  }
}

async function loadMermaid(): Promise<Mermaid> {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then(m => m.default)
  }
  return mermaidPromise
}

async function ensureInitialized(): Promise<Mermaid> {
  const mermaid = await loadMermaid()
  const text = readVar('--color-text', '#1c2620')
  const bg = readVar('--color-bg-white', '#eef0ec')
  const secondary = readVar('--color-text-secondary', 'rgba(28,38,32,0.65)')
  const accent = readVar('--color-accent', '#3d6b52')
  const border = readVar('--color-border', '#b0baa8')
  const key = `${text}|${bg}|${accent}`
  if (initialized && key === initThemeKey) return mermaid

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily:
      'system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC", "Noto Sans SC", sans-serif',
    themeVariables: {
      darkMode: false,
      background: bg,
      primaryColor: bg,
      primaryTextColor: text,
      primaryBorderColor: border,
      secondaryColor: bg,
      tertiaryColor: bg,
      lineColor: accent,
      textColor: text,
      mainBkg: bg,
      nodeBorder: border,
      clusterBkg: bg,
      titleColor: text,
      edgeLabelBackground: bg,
      tertiaryTextColor: secondary,
      fontSize: '14px',
    },
  })
  initialized = true
  initThemeKey = key
  return mermaid
}

let renderSeq = 0

/** Async Mermaid → SVG for `@meso.ai/ui` `renderMermaid` prop. */
export async function renderMermaid(source: string): Promise<string> {
  const mermaid = await ensureInitialized()
  const id = `meso-mermaid-${++renderSeq}-${Date.now().toString(36)}`
  const { svg } = await mermaid.render(id, source.trim())
  return svg
}
