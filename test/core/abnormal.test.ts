import * as assert from 'assert';
import { SocietyRole } from '../../src/core/society';
import {
  findAbnormalRoles,
  resumePrompt,
  taskMatchesLevel,
  SocietyTask,
} from '../../src/core/abnormal';

function role(level: SocietyRole['level'], id: string): SocietyRole {
  return { id, name: id, level, duty: id, dir: '/tmp', terminalEntryId: 'e' + id };
}

function task(id: string, status: string, assignee: string | null = 'dev'): SocietyTask {
  return { id, title: '任务' + id, level: 'module', parent: null, assignee, status };
}

describe('findAbnormalRoles', () => {
  it('doing 任务 + 同层级角色离线 → 该角色异常', () => {
    const out = findAbnormalRoles([{ role: role('dev', 'a'), online: false }], [task('1', 'doing')]);
    assert.deepStrictEqual(out.map((x) => x.role.id), ['a']);
  });
  it('doing 任务 + 同层级角色在线 → 不算异常', () => {
    const out = findAbnormalRoles([{ role: role('dev', 'a'), online: true }], [task('1', 'doing')]);
    assert.deepStrictEqual(out, []);
  });
  it('只有 todo，没有 doing → 不算异常', () => {
    const out = findAbnormalRoles([{ role: role('dev', 'a'), online: false }], [task('1', 'todo')]);
    assert.deepStrictEqual(out, []);
  });
  it('异常角色带回全部未完成任务（todo + doing）', () => {
    const out = findAbnormalRoles(
      [{ role: role('dev', 'a'), online: false }],
      [task('1', 'doing'), task('2', 'todo'), task('3', 'done')],
    );
    assert.deepStrictEqual(out[0].tasks.map((t) => t.id), ['1', '2']);
  });
  it('assignee 为空 → 离线角色都算异常', () => {
    const out = findAbnormalRoles(
      [
        { role: role('lead', 'l'), online: false },
        { role: role('dev', 'd'), online: false },
      ],
      [task('1', 'doing', null)],
    );
    assert.deepStrictEqual(out.map((x) => x.role.id), ['l', 'd']);
  });
  it('assignee 匹配不到任何角色时，兜底恢复全部离线角色', () => {
    const out = findAbnormalRoles(
      [
        { role: role('lead', 'l'), online: false },
        { role: role('dev', 'd'), online: true },
      ],
      [task('1', 'doing', '张三')],
    );
    assert.deepStrictEqual(out.map((x) => x.role.id), ['l']);
  });
});

describe('taskMatchesLevel', () => {
  it('认层级 key 与中文名，空 assignee 匹配任意层级', () => {
    assert.strictEqual(taskMatchesLevel(task('1', 'doing', 'dev'), 'dev'), true);
    assert.strictEqual(taskMatchesLevel(task('1', 'doing', '开发者'), 'dev'), true);
    assert.strictEqual(taskMatchesLevel(task('1', 'doing', '产品经理'), 'dev'), false);
    assert.strictEqual(taskMatchesLevel(task('1', 'doing', null), 'lead'), true);
  });
});

describe('resumePrompt', () => {
  it('单行，且包含两条硬要求与任务清单', () => {
    const p = resumePrompt(role('lead', 'l'), [task('1', 'doing', 'lead')]);
    assert.strictEqual(p.includes('\n'), false);
    assert.strictEqual(p.includes('保留原有任务项'), true);
    assert.strictEqual(p.includes('保持团队模式'), true);
    assert.strictEqual(p.includes('[doing] 任务1'), true);
  });
});