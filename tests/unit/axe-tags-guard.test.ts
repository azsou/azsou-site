/**
 * G08 扩展：e2e 的 axe 扫描一律用 tests/e2e/axe-tags.ts 的 AXE_TAGS（WCAG 2.2 AA，唯一来源），不得内联标签数组。
 * 纯静态扫描 tests/e2e/*.spec.ts，不需要浏览器。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = join(import.meta.dirname, '../e2e');
const specs = readdirSync(dir)
  .filter((name) => name.endsWith('.spec.ts'))
  .sort()
  .map((name) => ({ name, src: readFileSync(join(dir, name), 'utf8') }));
const axeSpecs = specs.filter((s) => s.src.includes('new AxeBuilder('));

describe('e2e axe 标签守卫', () => {
  it('没有 spec 内联 withTags([...]) 标签数组', () => {
    const offenders = specs.filter((s) => /withTags\(\s*\[/.test(s.src)).map((s) => s.name);
    expect(offenders, `内联标签数组：${offenders.join(', ')}`).toEqual([]);
  });

  it('含 AxeBuilder 的 spec 都用 withTags(AXE_TAGS) 并从 ./axe-tags 导入', () => {
    const offenders = axeSpecs
      .filter((s) => !/withTags\(\s*AXE_TAGS\s*\)/.test(s.src) || !s.src.includes("from './axe-tags'"))
      .map((s) => s.name);
    expect(offenders, `未用 AXE_TAGS：${offenders.join(', ')}`).toEqual([]);
  });

  it('扫描到的 AxeBuilder spec 不少于 9 个（防守卫空转）', () => {
    expect(axeSpecs.length, `只扫描到：${axeSpecs.map((s) => s.name).join(', ')}`).toBeGreaterThanOrEqual(9);
  });
});
