/**
 * Wrap OpenUI Lang in an HTML document that loads the official
 * @openuidev/browser-bundle (MIT) — no custom GenUI engine, no Vite bundling
 * of the React OpenUI stack (keeps demo / Vercel builds light).
 *
 * @see https://www.npmjs.com/package/@openuidev/browser-bundle
 */

const OPENUI_BUNDLE_JS =
  'https://cdn.jsdelivr.net/npm/@openuidev/browser-bundle@0.2.4/dist/openui-bundle.min.js'
const OPENUI_BUNDLE_CSS =
  'https://cdn.jsdelivr.net/npm/@openuidev/browser-bundle@0.2.4/dist/openui-styles.css'

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** HTML artifact for Meso ArtifactPanel (`html preview`, sandbox allow-scripts). */
export function wrapOpenUiLangAsHtml(args: {
  fileName: string
  openuiLang: string
}): string {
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
  html, body { margin: 0; padding: 0; background: #eef0ec; }
  #root { min-height: 100vh; padding: 8px; }
  .meso-openui-fallback {
    font-family: system-ui, sans-serif; font-size: 13px; color: #1c2620;
    padding: 16px; line-height: 1.5;
  }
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
