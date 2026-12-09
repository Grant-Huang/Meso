/**
 * Wrap OpenUI Lang in an HTML document that loads the official
 * @openuidev/browser-bundle (MIT) — no custom GenUI engine, no Vite bundling
 * of the React OpenUI stack (keeps demo / Vercel builds light).
 *
 * Typography & colors are mirrored from the host Meso session so the
 * embedded dashboard matches the main chat bubble (主会话).
 *
 * @see https://www.npmjs.com/package/@openuidev/browser-bundle
 */

const OPENUI_BUNDLE_JS =
  'https://cdn.jsdelivr.net/npm/@openuidev/browser-bundle@0.2.4/dist/openui-bundle.min.js'
const OPENUI_BUNDLE_CSS =
  'https://cdn.jsdelivr.net/npm/@openuidev/browser-bundle@0.2.4/dist/openui-styles.css'

/** Fallback when wrap runs outside a browser (Node / tests). Light Meso tokens. */
const MESO_LIGHT_FALLBACK = {
  bg: '#dde2db',
  bgElevated: '#e8ece6',
  bgWhite: '#eef0ec',
  text: '#1c2620',
  textSecondary: 'rgba(28,38,32,0.65)',
  textMuted: 'rgba(28,38,32,0.42)',
  accent: '#3d6b52',
  accentDark: '#2a5240',
  border: '#b0baa8',
  borderLight: 'rgba(28,38,32,0.10)',
  fsBody: '14px',
  fsCaption: '12px',
  fsTitle: '15px',
  fsSection: '18px',
  fontBody:
    'system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC", "Noto Sans SC", sans-serif',
  fontMono: 'ui-monospace, "SFMono-Regular", Consolas, monospace',
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function readCssVar(el: Element, name: string, fallback: string): string {
  try {
    const v = getComputedStyle(el).getPropertyValue(name).trim()
    return v || fallback
  } catch {
    return fallback
  }
}

/** Snapshot Meso session tokens from the host document (theme-aware). */
export function readMesoSessionTheme(
  doc: Document | null | undefined = typeof document !== 'undefined' ? document : null,
): typeof MESO_LIGHT_FALLBACK {
  const f = MESO_LIGHT_FALLBACK
  if (!doc?.documentElement) return { ...f }
  const root = doc.documentElement
  return {
    bg: readCssVar(root, '--color-bg', f.bg),
    bgElevated: readCssVar(root, '--color-bg-elevated', f.bgElevated),
    bgWhite: readCssVar(root, '--color-bg-white', f.bgWhite),
    text: readCssVar(root, '--color-text', f.text),
    textSecondary: readCssVar(root, '--color-text-secondary', f.textSecondary),
    textMuted: readCssVar(root, '--color-text-muted', f.textMuted),
    accent: readCssVar(root, '--color-accent', f.accent),
    accentDark: readCssVar(root, '--color-accent-dark', f.accentDark),
    border: readCssVar(root, '--color-border', f.border),
    borderLight: readCssVar(root, '--color-border-light', f.borderLight),
    fsBody: readCssVar(root, '--meso-fs-body', f.fsBody),
    fsCaption: readCssVar(root, '--meso-fs-caption', f.fsCaption),
    fsTitle: readCssVar(root, '--meso-fs-title', f.fsTitle),
    fsSection: readCssVar(root, '--meso-fs-section', f.fsSection),
    fontBody: f.fontBody,
    fontMono: f.fontMono,
  }
}

function buildMesoOpenUiThemeCss(theme: typeof MESO_LIGHT_FALLBACK): string {
  const body = theme.fsBody
  const caption = theme.fsCaption
  const title = theme.fsTitle
  const section = theme.fsSection
  const font = theme.fontBody
  const mono = theme.fontMono
  // ChatBubble prose: body 14px / 1.65; headings stay near body (1–1.15em).
  return `
:root {
  --openui-font-body: ${font};
  --openui-font-heading: ${font};
  --openui-font-label: ${font};
  --openui-font-code: ${mono};
  --openui-font-numbers: ${font};
  --openui-font-size-xs: ${caption};
  --openui-font-size-sm: ${body};
  --openui-font-size-md: ${body};
  --openui-font-size-lg: ${title};
  --openui-font-size-xl: ${section};
  --openui-font-size-2xl: ${section};
  --openui-font-size-3xl: ${section};
  --openui-font-size-4xl: ${section};
  --openui-font-size-5xl: ${section};
  --openui-line-height-body: 1.65;
  --openui-background: ${theme.bg};
  --openui-foreground: ${theme.bgWhite};
  --openui-popover-background: ${theme.bgElevated};
  --openui-border-default: ${theme.borderLight};
  --openui-text-neutral-primary: ${theme.text};
  --openui-text-neutral-secondary: ${theme.textSecondary};
  --openui-text-neutral-tertiary: ${theme.textMuted};
  --openui-text-neutral-link: ${theme.accent};
  --openui-text-brand: ${theme.accent};
  --openui-text-black: ${theme.text};
  --openui-text-body-default: 400 ${body}/1.65 ${font};
  --openui-text-body-default-heavy: 600 ${body}/1.65 ${font};
  --openui-text-body-lg: 400 ${title}/1.65 ${font};
  --openui-text-body-lg-heavy: 600 ${title}/1.65 ${font};
  --openui-text-body-sm: 400 ${body}/1.65 ${font};
  --openui-text-body-sm-heavy: 600 ${body}/1.65 ${font};
  --openui-text-body-xs: 400 ${caption}/1.5 ${font};
  --openui-text-body-xs-heavy: 600 ${caption}/1.5 ${font};
  --openui-text-label-default: 400 ${body}/1.4 ${font};
  --openui-text-label-default-heavy: 600 ${body}/1.4 ${font};
  --openui-text-label-lg: 400 ${title}/1.4 ${font};
  --openui-text-label-lg-heavy: 600 ${title}/1.4 ${font};
  --openui-text-label-sm: 400 ${caption}/1.35 ${font};
  --openui-text-label-sm-heavy: 600 ${caption}/1.35 ${font};
  --openui-text-label-xs: 400 ${caption}/1.35 ${font};
  --openui-text-label-xs-heavy: 600 ${caption}/1.35 ${font};
  --openui-text-heading-xs: 600 ${body}/1.35 ${font};
  --openui-text-heading-sm: 600 ${title}/1.3 ${font};
  --openui-text-heading-md: 600 ${section}/1.3 ${font};
  --openui-text-heading-lg: 650 ${section}/1.25 ${font};
  --openui-text-heading-xl: 650 ${section}/1.2 ${font};
  --openui-text-numbers-default: 400 ${body}/1.65 ${font};
  --openui-text-numbers-default-heavy: 600 ${body}/1.65 ${font};
  --openui-text-numbers-sm: 400 ${body}/1.65 ${font};
  --openui-text-numbers-sm-heavy: 600 ${body}/1.65 ${font};
  --openui-text-numbers-xs: 400 ${caption}/1.5 ${font};
  --openui-text-numbers-xs-heavy: 600 ${caption}/1.5 ${font};
  --openui-text-numbers-lg: 400 ${title}/1.65 ${font};
  --openui-text-numbers-lg-heavy: 600 ${title}/1.65 ${font};
  --openui-text-numbers-heading-sm: 600 ${title}/1.3 ${font};
  --openui-text-numbers-heading-md: 600 ${section}/1.3 ${font};
  --openui-text-numbers-heading-lg: 650 ${section}/1.25 ${font};
  --openui-text-numbers-heading-xl: 650 ${section}/1.2 ${font};
  --openui-text-code-default: 400 ${caption}/1.5 ${mono};
  --openui-text-code-default-heavy: 600 ${caption}/1.5 ${mono};
  --openui-text-code-sm: 400 ${caption}/1.5 ${mono};
  --openui-text-code-sm-heavy: 600 ${caption}/1.5 ${mono};
}
html, body {
  margin: 0;
  padding: 0;
  background: ${theme.bg};
  color: ${theme.text};
  font-family: ${font};
  font-size: ${body};
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}
#root {
  min-height: 100vh;
  padding: 8px;
  color: ${theme.text};
  font-family: inherit;
  font-size: inherit;
  line-height: inherit;
}
.meso-openui-fallback {
  font-family: ${font};
  font-size: ${body};
  color: ${theme.text};
  padding: 16px;
  line-height: 1.65;
}
`
}

/** HTML artifact for Meso ArtifactPanel (`html preview`, sandbox allow-scripts). */
export function wrapOpenUiLangAsHtml(args: {
  fileName: string
  openuiLang: string
  /** Optional; defaults to live Meso session tokens from `document`. */
  theme?: typeof MESO_LIGHT_FALLBACK
}): string {
  const theme = args.theme ?? readMesoSessionTheme()
  const themeCss = buildMesoOpenUiThemeCss(theme)
  // Embed Lang as JSON so we don't fight HTML/script escaping of quotes.
  const payload = JSON.stringify(args.openuiLang)
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(args.fileName)} · OpenUI</title>
<link rel="stylesheet" href="${OPENUI_BUNDLE_CSS}"/>
<style>
${themeCss}
</style>
</head>
<body>
  <div id="root">
    <div class="meso-openui-fallback">正在加载 OpenUI browser-bundle…</div>
  </div>
  <script src="${OPENUI_BUNDLE_JS}"><\/script>
  <script>
  (function () {
    var response = ${payload};
    var root = document.getElementById('root');
    function fail(msg) {
      root.innerHTML = '<div class="meso-openui-fallback"></div><pre class="meso-openui-fallback" style="white-space:pre-wrap;font-size:11px;opacity:.75;margin-top:8px"></pre>';
      root.querySelector('div').textContent = msg;
      root.querySelector('pre').textContent = String(response).slice(0, 1600);
    }
    if (!window.__OpenUI) {
      fail('无法加载 OpenUI browser-bundle（CDN）。请检查网络后重试。');
      return;
    }
    try {
      var React = window.__OpenUI.React;
      var createRoot = window.__OpenUI.createRoot;
      var Renderer = window.__OpenUI.Renderer;
      var library = window.__OpenUI.openuiChatLibrary;
      root.innerHTML = '';
      createRoot(root).render(React.createElement(Renderer, { response: response, library: library }));
    } catch (err) {
      fail('OpenUI Renderer 失败: ' + (err && err.message ? err.message : String(err)));
    }
  })();
  <\/script>
</body>
</html>`
}
