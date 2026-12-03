import * as assert from 'assert';
import { recoveryPrompt, turnLooksInterrupted } from '../../src/core/interrupt';

function rec(o: Record<string, unknown>): string {
  return JSON.stringify(o);
}

describe('turnLooksInterrupted', () => {
  it('assistant 最后是 tool_use → 中断', () => {
    const tail = rec({ type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'Bash' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), true);
  });
  it('assistant end_turn → 正常完成', () => {
    const tail = rec({ type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), false);
  });
  it('元数据记录在末尾 → 跳过它们看最后一条对话', () => {
    const tail = [
      rec({ type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'done' }] } }),
      rec({ type: 'ai-title', aiTitle: '任务' }),
      rec({ type: 'mode', mode: 'normal' }),
    ].join('\n');
    assert.strictEqual(turnLooksInterrupted(tail), false);
  });
  it('user 最后是 tool_result → 中断', () => {
    const tail = rec({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), true);
  });
  it('user 最后是真实提问 → 中断', () => {
    const tail = rec({ type: 'user', message: { content: [{ type: 'text', text: '继续做任务' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), true);
  });
  it('用户主动 Ctrl+C 中止 → 不算异常', () => {
    const tail = rec({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), false);
  });
  it('/clear 合成消息 → 不算异常', () => {
    const tail = rec({ type: 'user', message: { content: [{ type: 'text', text: '<command-name>/clear</command-name>' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), false);
  });
  it('只有子代理记录 / 空串 → 不算异常', () => {
    const tail = rec({ type: 'assistant', isSidechain: true, message: { stop_reason: 'tool_use', content: [{ type: 'tool_use' }] } });
    assert.strictEqual(turnLooksInterrupted(tail), false);
    assert.strictEqual(turnLooksInterrupted(''), false);
  });
});

describe('recoveryPrompt', () => {
  it('单行，含两条硬要求与任务名', () => {
    const p = recoveryPrompt('修复登录');
    assert.strictEqual(p.includes('\n'), false);
    assert.strictEqual(p.includes('保留原有任务项'), true);
    assert.strictEqual(p.includes('保持团队模式'), true);
    assert.strictEqual(p.includes('修复登录'), true);
  });
});