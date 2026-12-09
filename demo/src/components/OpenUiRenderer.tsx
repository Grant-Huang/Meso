/**
 * Thin adapter: render OpenUI Lang with the official MIT OpenUI stack.
 * @see https://github.com/thesysdev/openui
 */
import { Renderer } from '@openuidev/react-lang'
import { ThemeProvider, openuiLibrary } from '@openuidev/react-ui'
import '@openuidev/react-ui/styles/index.css'

export function OpenUiRenderer({
  response,
  isStreaming = false,
}: {
  response: string
  isStreaming?: boolean
}) {
  if (!response.trim()) {
    return (
      <div style={{ padding: 16, color: 'var(--color-text-muted)', fontSize: 13 }}>
        等待 OpenUI Lang…
      </div>
    )
  }

  return (
    <div className="meso-openui-host" style={{ padding: 12, height: '100%', overflow: 'auto', background: 'var(--color-bg)' }}>
      <ThemeProvider mode="light">
        <Renderer response={response} library={openuiLibrary} isStreaming={isStreaming} />
      </ThemeProvider>
    </div>
  )
}
