/**
 * 形象契约测试（ADR-0005、ADR-0008、REQ-ART-003/012、T006-11/25）：assets/pet/skins/ 下的每套形象都要通过。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PARAM_NAMES } from '../domain/params';
import { parseRig, type PartsDoc, type RigDoc } from './rig';
import { parseSkin } from './skinRegistry';

const SKINS = join(__dirname, '../../assets/pet/skins');
const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf-8')) as T;
const ids = readdirSync(SKINS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

describe.each(ids)('形象 %s', (id) => {
  const dir = join(SKINS, id);
  const doc = read<RigDoc>(join(dir, 'rig.json'));
  const partsDoc = read<PartsDoc>(join(dir, 'parts.json'));

  it('REQ-ART-012 skin.json 合法，id 与目录名一致', () => {
    const skin = parseSkin(read(join(dir, 'skin.json')));
    expect(skin.id).toBe(id);
  });

  it('REQ-ART-003 rig.json 可以严格解析；没绑定的 PetParam 都写明了原因', () => {
    const rig = parseRig(doc, partsDoc);
    for (const p of rig.unbound) expect(doc.unboundParams[p], p).toBeTruthy();
    expect(rig.unbound.length).toBeLessThan(PARAM_NAMES.length / 2);
  });

  it('REQ-ART-002 rig 引用的部件文件都存在', () => {
    const rig = parseRig(doc, partsDoc);
    for (const p of rig.parts) expect(existsSync(join(dir, p.file)), p.file).toBe(true);
  });

  it('T006-25 锚点和命中形状都在画布内', () => {
    const { width, height } = partsDoc.canvas;
    const inside = ([x, y]: readonly [number, number]) =>
      x >= 0 && y >= 0 && x <= width && y <= height;
    expect(inside(doc.anchors.headCenter)).toBe(true);
    expect(inside(doc.anchors.keyboard)).toBe(true);
    for (const s of doc.hitShapes) {
      const pts = 'ellipse' in s ? [[s.ellipse[0], s.ellipse[1]] as const] : s.polygon;
      for (const pt of pts) expect(inside(pt)).toBe(true);
    }
  });
});
