import { describe, expect, it, vi } from 'vitest';
import { describeImport, runSettingsImport, shouldClearSettingsCache } from '@/lib/settings-import-run';

const items = [{ slug: 'announcement' }, { slug: 'forum' }, { slug: 'registration' }];
const names: Record<string, string> = { announcement: '公告', forum: '论坛', registration: '注册' };
const label = (s: string) => names[s] ?? s;

describe('设置导入逐项汇报', () => {
  it('三项全成功：全部保存，无失败，无未处理', async () => {
    const save = vi.fn(async () => undefined);
    const r = await runSettingsImport(items, save);
    expect(r).toEqual({ saved: ['announcement', 'forum', 'registration'], failed: null, skipped: [] });
    expect(save).toHaveBeenCalledTimes(3);
  });

  it('第 1 项失败：什么都没保存，后两项未处理，只调用 1 次', async () => {
    const boom = new Error('boom');
    const save = vi.fn(async () => {
      throw boom;
    });
    const r = await runSettingsImport(items, save);
    expect(r.saved).toEqual([]);
    expect(r.failed).toEqual({ slug: 'announcement', error: boom });
    expect(r.skipped).toEqual(['forum', 'registration']);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('第 2 项失败：第 1 项保留，第 3 项不处理，调用 2 次', async () => {
    const save = vi.fn(async (i: { slug: string }) => {
      if (i.slug === 'forum') throw new Error('x');
    });
    const r = await runSettingsImport(items, save);
    expect(r.saved).toEqual(['announcement']);
    expect(r.failed?.slug).toBe('forum');
    expect(r.skipped).toEqual(['registration']);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('有任何已保存项就必须清缓存（含部分失败），一项都没保存则不清', () => {
    expect(shouldClearSettingsCache({ saved: [], failed: { slug: 'a', error: 1 }, skipped: [] })).toBe(false);
    expect(shouldClearSettingsCache({ saved: ['a'], failed: { slug: 'b', error: 1 }, skipped: [] })).toBe(
      true,
    );
    expect(shouldClearSettingsCache({ saved: ['a', 'b'], failed: null, skipped: [] })).toBe(true);
  });

  it('汇报文案：成功给项数；失败同时给出已保存、失败、未处理并声明不回滚', () => {
    expect(describeImport({ saved: ['a', 'b', 'c'], failed: null, skipped: [] }, label, '')).toBe(
      '已导入 3 项设置。',
    );
    const t = describeImport(
      { saved: ['announcement'], failed: { slug: 'forum', error: 1 }, skipped: ['registration'] },
      label,
      '网络错误',
    );
    expect(t).toContain('已保存：公告');
    expect(t).toContain('失败：论坛（网络错误）');
    expect(t).toContain('未处理：注册');
    expect(t).toContain('不会回滚');
  });
});
