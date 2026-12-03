import { SocietyLevel, SocietyRole, levelLabel } from './society';

/** tasks.json 里的一条任务（由 task.py 写入）。 */
export interface SocietyTask {
  id: string;
  title: string;
  level: string;
  parent: string | null;
  assignee: string | null;
  status: string;
}

/** 一个角色此刻是否在线（由调用方用 tmux 判定）。 */
export interface RoleLiveness {
  role: SocietyRole;
  online: boolean;
}

/** 一个需要恢复的角色 + 它要带回提示词里的任务（全部未完成任务）。 */
export interface AbnormalRole {
  role: SocietyRole;
  tasks: SocietyTask[];
}

/** 未完成 = todo 或 doing；done/rejected 不再需要恢复。 */
export function unfinishedTasks(tasks: SocietyTask[]): SocietyTask[] {
  return tasks.filter((t) => t.status === 'todo' || t.status === 'doing');
}

/**
 * 任务是否属于某个层级：assignee 为空表示任意层级；否则同时认层级 key
 * （'dev'）和中文名（'开发者'）。
 */
export function taskMatchesLevel(task: SocietyTask, level: SocietyLevel): boolean {
  const a = (task.assignee ?? '').trim();
  return a.length === 0 || a === level || a === levelLabel(level);
}

/**
 * 找出「异常中止」的角色。
 *
 * 判据：
 * - 只看 doing 任务；一条 doing 都没有 → 没有异常。
 * - 某条 doing 任务只要存在一个在线角色能接（同层级；assignee 为空时任意层级），
 *   就不算异常 —— 说明团队还在推进它。
 * - 异常任务归属给「能接它但已离线」的角色；每个异常角色带回**全部未完成任务**，
 *   让恢复提示词能要求「一个都不能少」。
 * - 兜底：有异常任务、但 assignee 匹配不到任何角色（比如写的是人名）时，
 *   把所有离线角色都算作待恢复 —— 宁可多恢复一个，也不要漏掉真正中断的。
 */
export function findAbnormalRoles(roles: RoleLiveness[], tasks: SocietyTask[]): AbnormalRole[] {
  const unfinished = unfinishedTasks(tasks);
  const doing = unfinished.filter((t) => t.status === 'doing');
  if (doing.length === 0) return [];

  const handled = (t: SocietyTask): boolean =>
    roles.some((r) => r.online && taskMatchesLevel(t, r.role.level));
  const dead = doing.filter((t) => !handled(t));
  if (dead.length === 0) return [];

  const out: AbnormalRole[] = [];
  for (const r of roles) {
    if (r.online) continue;
    if (dead.some((t) => taskMatchesLevel(t, r.role.level))) {
      out.push({ role: r.role, tasks: unfinished });
    }
  }
  if (out.length === 0) {
    for (const r of roles) {
      if (!r.online) out.push({ role: r.role, tasks: unfinished });
    }
  }
  return out;
}

/** 提示词里最多列多少条任务（其余用一句话带过，避免 send-keys 的行太长）。 */
const PROMPT_TASK_LIMIT = 20;

/**
 * 恢复提示词。**必须是单行**：tmux send-keys 里的换行等同 Enter，多行会被
 * 拆成多条用户消息逐条执行。所以任务标题里的空白也统一压成空格。
 */
export function resumePrompt(role: SocietyRole, tasks: SocietyTask[]): string {
  const unfinished = unfinishedTasks(tasks);
  const listed = unfinished
    .slice(0, PROMPT_TASK_LIMIT)
    .map((t) => `[${t.status}] ${t.title.replace(/\s+/g, ' ').trim()}`)
    .join('；');
  const more = unfinished.length > PROMPT_TASK_LIMIT ? '；其余任务见任务线' : '';
  return (
    `society 任务恢复：你是${levelLabel(role.level)}（${role.duty}），刚才的会话异常中止，请继续未完成的工作。` +
    '铁律：1) 保留原有任务项，未完成任务一个都不能少、逐条做完，不得删减、合并或跳过任何任务点；' +
    '2) 保持团队模式：仍按你的层级把工作分派给下级团队 agent，自己只做本层级职责，不要自己接手团队 agent 的工作；' +
    '3) 先读任务线与你的 memory.md 核对原始任务再继续，完成后用 task.py 更新状态并回报上级。' +
    `未完成任务：${listed}${more}`
  );
}