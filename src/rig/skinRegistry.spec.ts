import { describe, expect, it } from 'vitest';
import { parseSkin, SkinRegistry, PLACEHOLDER_SKIN } from './skinRegistry';

const skin = (id: string, order: number, status: 'ready' | 'wip') => ({
  schema_version: 1,
  id,
  name: id,
  order,
  status,
});

describe('parseSkin（ADR-0008）', () => {
  it('T001-25 合法的 skin.json', () => {
    expect(parseSkin(skin('a-soft', 0, 'wip'))).toEqual({
      id: 'a-soft',
      name: 'a-soft',
      order: 0,
      status: 'wip',
    });
  });
  it('T001-25 拒绝未知字段、未知状态、非法 id', () => {
    expect(() => parseSkin({ ...skin('a', 0, 'ready'), extra: 1 })).toThrow();
    expect(() => parseSkin({ ...skin('a', 0, 'ready'), status: 'done' })).toThrow();
    expect(() => parseSkin(skin('A B', 0, 'ready'))).toThrow();
    expect(() => parseSkin({ ...skin('a', 0, 'ready'), schema_version: 2 })).toThrow();
  });
});

describe('SkinRegistry', () => {
  const reg = new SkinRegistry(
    [skin('d', 3, 'wip'), skin('b', 1, 'ready'), skin('a', 0, 'wip')].map(parseSkin),
  );

  it('T001-25 菜单列表：占位形象在前，其余按 order 排序；制作中的也列出（供 Gate 3 评审）', () => {
    expect(reg.menu().map((s) => s.id)).toEqual([PLACEHOLDER_SKIN, 'a', 'b', 'd']);
  });

  it('T001-25 resolve：已知形象原样返回，未知或空的回退到占位形象', () => {
    expect(reg.resolve('b')).toBe('b');
    expect(reg.resolve('a')).toBe('a');
    expect(reg.resolve('zzz')).toBe(PLACEHOLDER_SKIN);
    expect(reg.resolve('')).toBe(PLACEHOLDER_SKIN);
  });
});
