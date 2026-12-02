import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { AXE_TAGS } from './axe-tags';

/**
 * axe 正向对照：证明 AXE_TAGS 真的会跑 target-size（WCAG 2.5.8，24px 最小目标）。
 * 用 page.setContent 载入人造页面，不请求服务器。单个孤立小按钮会被间距例外放过，
 * 所以必须放两个相邻的 12px 按钮，让彼此落在对方 24px 圈内。
 * 只证明规则会触发，不证明真实页面符合；真实页面的结论来自 a11y.spec.ts / admin.spec.ts。
 */
const doc = (size: number, gap: number) => `<!doctype html>
<html lang="zh-CN"><head><title>axe control</title></head><body><main>
<div style="display:flex;gap:${gap}px">
<button type="button" aria-label="按钮一" style="width:${size}px;height:${size}px;padding:0;border:0;min-width:0;min-height:0"></button>
<button type="button" aria-label="按钮二" style="width:${size}px;height:${size}px;padding:0;border:0;min-width:0;min-height:0"></button>
</div>
</main></body></html>`;

test.describe('axe 正向对照', () => {
  test('AXE_TAGS 必须能抓到过小且相邻的目标（target-size）', async ({ page }, info) => {
    test.skip(!/-desktop$/.test(info.project.name), '正向对照只需每个引擎跑一次');
    await page.setContent(doc(12, 2));
    const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(r.violations.map((v) => v.id)).toContain('target-size');
  });
});
