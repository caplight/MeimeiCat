/**
 * 形象清单（ADR-0008、T001-25）。纯函数，不依赖 Pixi。
 * - 占位形象（几何图形）永远可用，作为回退；
 * - 制作中（wip）的形象也列在菜单里，标注「制作中」，方便在桌面上做 Gate 3 评审
 *   （clarifications 第 4 轮 A-8；ADR-0008 原文只列 ready，待 Gate 3 后再收紧）。
 */
export const PLACEHOLDER_SKIN = 'placeholder';

export interface SkinInfo {
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly status: 'ready' | 'wip';
}

const KEYS = ['schema_version', 'id', 'name', 'order', 'status'];

export function parseSkin(raw: unknown): SkinInfo {
  const o = raw as Record<string, unknown>;
  const bad = (msg: string): never => {
    throw new Error(`skin.json：${msg}`);
  };
  if (typeof raw !== 'object' || raw === null) bad('必须是对象');
  const unknown = Object.keys(o).filter((k) => !KEYS.includes(k));
  if (unknown.length) bad(`未知字段 ${unknown.join(', ')}`);
  if (o.schema_version !== 1) bad('schema_version 必须是 1');
  if (typeof o.id !== 'string' || !/^[a-z0-9-]+$/.test(o.id))
    bad('id 只能包含小写字母、数字和连字符');
  if (typeof o.name !== 'string' || !o.name) bad('缺少 name');
  if (typeof o.order !== 'number' || !Number.isInteger(o.order)) bad('order 必须是整数');
  if (o.status !== 'ready' && o.status !== 'wip') bad('status 只能是 ready 或 wip');
  return {
    id: o.id as string,
    name: o.name as string,
    order: o.order as number,
    status: o.status as 'ready' | 'wip',
  };
}

export class SkinRegistry {
  private readonly skins: ReadonlyArray<SkinInfo>;

  constructor(skins: ReadonlyArray<SkinInfo>) {
    this.skins = [...skins].sort((a, b) => a.order - b.order);
  }

  /** 托盘菜单「形象」子菜单的顺序（占位形象在最前） */
  menu(): ReadonlyArray<{ id: string; name: string; status: SkinInfo['status'] }> {
    return [{ id: PLACEHOLDER_SKIN, name: '占位形象', status: 'ready' as const }, ...this.skins];
  }

  resolve(id: string): string {
    return this.skins.some((s) => s.id === id) ? id : PLACEHOLDER_SKIN;
  }
}
