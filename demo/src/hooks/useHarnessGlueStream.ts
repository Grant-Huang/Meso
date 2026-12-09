import { useCallback, useRef, useState } from 'react'
import { applyEvent, createInitialStreamState } from '@meso.ai/types'
import type { SSEEvent, StreamState, StreamStatus } from '@meso.ai/ui'
import { runHarnessGlue } from '../harness-glue/orchestrator'
import type { OrchestratorOptions } from '../harness-glue/types'

/**
 * useHarnessGlueStream — drives the Harness Glue MVP orchestrator and
 * folds Meso SSE events into StreamState (same path as other demo hooks).
 */
export function useHarnessGlueStream() {
  const [state, setState] = useState<StreamState>(createInitialStreamState)
  const abortRef = useRef<AbortController | null>(null)

  const emit = useCallback((e: SSEEvent) => {
    setState(prev => applyEvent(prev, e))
  }, [])

  const abort = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setState(prev => ({ ...prev, status: 'idle' as StreamStatus }))
  }, [])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setState(createInitialStreamState())
  }, [])

  const send = useCallback(async (text: string, opts: OrchestratorOptions = {}) => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setState({ ...createInitialStreamState(), status: 'streaming' })

    try {
      await runHarnessGlue(text, emit, ctrl.signal, opts)
      if (ctrl.signal.aborted) {
        setState(prev => ({ ...prev, status: 'idle' }))
      }
    } catch (err) {
      if (ctrl.signal.aborted) return
      const message = err instanceof Error ? err.message : String(err)
      emit({
        type: 'error',
        schema_version: '1.0',
        payload: { message, code: 'GLUE_ORCHESTRATOR_ERROR' },
      })
    }
  }, [emit])

  return { state, send, abort, reset }
}
