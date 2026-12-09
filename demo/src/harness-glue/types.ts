/** Harness Glue MVP — shared types for thin orchestration over existing harnesses. */

export type RouteIntent =
  | 'simple_qa'
  | 'skill_news'
  | 'skill_chart'
  | 'skill_excel_ui'
  | 'code_light'
  | 'escalate_opencode'

/** Optional spreadsheet attachment for Generative UI analysis. */
export interface ExcelAttachmentInput {
  fileName: string
  buffer?: ArrayBuffer
  matrix?: unknown[][]
  sheetName?: string
  /** Multi-sheet workbook (preferred — each sheet → SQLite table) */
  sheets?: Array<{ sheetName: string; matrix: unknown[][] }>
}

export type ModelProviderId = 'groq' | 'ai_studio' | 'local_stub'

export interface ModelEndpoint {
  id: ModelProviderId
  name: string
  model: string
  /** Simulated rpm / free-tier hint for UI */
  tier: 'free' | 'low_cost' | 'local'
}

export interface RouteDecision {
  intent: RouteIntent
  reason: string
  confidence: number
  /** Skill template id when intent is skill_* */
  skillId?: string
  /** Soft hint before hard fuse */
  suggestedMaxSteps: number
}

export interface GatewayCallResult {
  provider: ModelEndpoint
  text: string
  latencyMs: number
  /** True when this call came from a failover after 429/error */
  failover: boolean
  previousError?: string
}

export interface FuseState {
  steps: number
  failures: number
  maxSteps: number
  maxFailures: number
  tripped: boolean
  tripReason?: string
}

export interface EscalationPacket {
  schema: 'meso.opencode.handoff/v1'
  created_at: string
  user_goal: string
  route: RouteDecision
  fuse: FuseState
  /** Structured context the heavy harness should resume from */
  context: {
    attempted_steps: string[]
    artifacts: Array<{ id: string; lang: string; summary: string }>
    constraints: string[]
  }
  /** What OpenCode should prioritize */
  ask_opencode: {
    mode: 'multi_file_repair' | 'deep_refactor' | 'investigation'
    acceptance: string[]
  }
}

export interface OrchestratorOptions {
  /** Hard step ceiling (default 6 for light harness) */
  maxSteps?: number
  /** Consecutive tool/model failures before escalate (default 2) */
  maxFailures?: number
  /** Force first gateway provider to 429 once (demo) */
  simulate429?: boolean
  /** Force escalate regardless of router (demo) */
  forceEscalate?: boolean
  /** Spreadsheet for Excel → Generative UI path */
  excel?: ExcelAttachmentInput
}
