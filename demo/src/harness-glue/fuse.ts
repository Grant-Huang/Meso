import type { FuseState, OrchestratorOptions } from './types'

export function createFuse(opts: OrchestratorOptions = {}): FuseState {
  return {
    steps: 0,
    failures: 0,
    maxSteps: opts.maxSteps ?? 6,
    maxFailures: opts.maxFailures ?? 2,
    tripped: false,
  }
}

export function bumpStep(fuse: FuseState, label: string): FuseState {
  const steps = fuse.steps + 1
  if (steps > fuse.maxSteps) {
    return {
      ...fuse,
      steps,
      tripped: true,
      tripReason: `步数熔断：已执行 ${steps} 步（上限 ${fuse.maxSteps}），触发于「${label}」`,
    }
  }
  return { ...fuse, steps }
}

export function bumpFailure(fuse: FuseState, reason: string): FuseState {
  const failures = fuse.failures + 1
  if (failures >= fuse.maxFailures) {
    return {
      ...fuse,
      failures,
      tripped: true,
      tripReason: `失败熔断：连续失败 ${failures} 次（上限 ${fuse.maxFailures}）— ${reason}`,
    }
  }
  return { ...fuse, failures }
}

export function resetFailures(fuse: FuseState): FuseState {
  return { ...fuse, failures: 0 }
}
