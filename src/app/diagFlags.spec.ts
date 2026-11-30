import { describe, expect, it } from 'vitest';
import { parseDiagFlags } from './diagFlags';

describe('诊断实验开关（T001-28）', () => {
  it('T001-28 逗号分隔、忽略大小写和空格；只接受白名单', () => {
    const f = parseDiagFlags(' DOM, canvas ,bogus,,preserve ');
    expect([...f].sort()).toEqual(['canvas', 'dom', 'preserve']);
  });
  it('T001-28 空值或非字符串 → 没有开关', () => {
    expect(parseDiagFlags('').size).toBe(0);
    expect(parseDiagFlags(null).size).toBe(0);
    expect(parseDiagFlags(undefined).size).toBe(0);
  });
});
