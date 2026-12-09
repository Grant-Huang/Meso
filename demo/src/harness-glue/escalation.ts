import type { EscalationPacket, FuseState, RouteDecision } from './types'

export function buildEscalationPacket(args: {
  userGoal: string
  route: RouteDecision
  fuse: FuseState
  attemptedSteps: string[]
  artifacts?: EscalationPacket['context']['artifacts']
  mode?: EscalationPacket['ask_opencode']['mode']
}): EscalationPacket {
  return {
    schema: 'meso.opencode.handoff/v1',
    created_at: new Date().toISOString(),
    user_goal: args.userGoal,
    route: args.route,
    fuse: args.fuse,
    context: {
      attempted_steps: args.attemptedSteps,
      artifacts: args.artifacts ?? [],
      constraints: [
        '优先复用现有测试，禁止弱化断言',
        '保持 Meso SSE 协议兼容',
        '小模型侧已熔断/升级，勿回退到长试错循环',
      ],
    },
    ask_opencode: {
      mode: args.mode ?? 'multi_file_repair',
      acceptance: [
        '相关测试通过',
        '变更集可审查（最小 diff）',
        '回写结构化结果供 Meso UI 展示',
      ],
    },
  }
}

export function formatEscalationMarkdown(packet: EscalationPacket): string {
  return [
    '## 已升级至 OpenCode（重型 Harness）',
    '',
    `**用户目标**：${packet.user_goal}`,
    '',
    `**升级原因**：${packet.route.reason}`,
    packet.fuse.tripReason ? `\n**熔断**：${packet.fuse.tripReason}` : '',
    '',
    '轻量 Harness 已停止试错。下方 `opencode-handoff` artifact 为结构化交接包，',
    'OpenCode / 工程级 Agent 可直接读取并继续。',
  ]
    .filter(Boolean)
    .join('\n')
}
