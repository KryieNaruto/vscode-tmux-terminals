import { isSyntheticUserText } from './conversation';

/** 从 content 里取纯文本（string 或分块数组）。 */
function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block === null || typeof block !== 'object') continue;
      const b = block as { type?: unknown; text?: unknown };
      if (b.type === 'text' && typeof b.text === 'string') return b.text;
    }
  }
  return '';
}

/**
 * 从 transcript 尾部判断「最后一轮是不是被打断」。
 *
 * 只用**已经落盘的记录**：跳过后台子代理（isSidechain）与 ai-title /
 * last-prompt / mode 这类元数据，只看最后一条 user / assistant。
 *
 * - assistant 最后一条带 tool_use → 在等工具结果时被杀，算中断；
 * - assistant 的 stop_reason 不是 end_turn / max_tokens → 生成到一半被杀；
 * - user 最后一条是 tool_result 或真实提问 → 助手还没回应，算中断；
 * - user 主动 Ctrl+C 中止（`[Request interrupted by user`）或 /clear 之类
 *   合成消息 → 不算异常，不该自动续接。
 *
 * 解析不出的行一律跳过（尾部窗口首行可能被截断），绝不抛错。
 */
export function turnLooksInterrupted(tail: string): boolean {
  const lines = tail.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const raw = lines[i].trim();
    if (raw.length === 0) continue;
    let o: unknown;
    try {
      o = JSON.parse(raw);
    } catch {
      continue;
    }
    if (typeof o !== 'object' || o === null) continue;
    const rec = o as Record<string, unknown>;
    if (rec.isSidechain === true) continue;
    const type = rec.type;
    if (type !== 'user' && type !== 'assistant') continue;

    const msg = rec.message as { content?: unknown; stop_reason?: unknown } | undefined;
    const content = msg?.content;
    const blocks = Array.isArray(content) ? content : [];
    const kinds = blocks.map((b) => (b as { type?: unknown } | null)?.type);

    if (type === 'assistant') {
      if (kinds.includes('tool_use')) return true;
      const stop = msg?.stop_reason;
      return stop !== 'end_turn' && stop !== 'max_tokens';
    }
    if (kinds.includes('tool_result')) return true;
    const text = textOf(content);
    if (/\[Request interrupted by user/i.test(text)) return false;
    if (isSyntheticUserText(text)) return false;
    return true;
  }
  return false;
}

/**
 * 续接提示词。**必须是单行**：tmux send-keys 里的换行等同 Enter，多行会被
 * 拆成多条用户消息逐条执行。
 */
export function recoveryPrompt(taskTitle?: string): string {
  const name = (taskTitle ?? '').replace(/\s+/g, ' ').trim();
  const task = name.length > 0 ? `（中断时的任务：${name}）` : '';
  return (
    `终端任务恢复：你上一次的会话异常中止${task}，请继续原任务。` +
    '硬性要求：1) 保留原有任务项——原任务清单里的每一项都必须保留并完成，不得缺少任何任务点、不得删减、合并或跳过；' +
    '2) 保持团队模式——继续用团队 agent 分工推进，该派给团队成员/下级 agent 的就派出去，不要自己接手团队 agent 的工作；' +
    '3) 先核对当前任务清单和上下文，从中断处继续，不要从头再做一遍。'
  );
}