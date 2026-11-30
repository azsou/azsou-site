import { describe, expect, it } from 'vitest';
import {
  LIVE_FEED_LIMIT,
  listAllPublishedArticles,
  liveFeedDate,
  liveFeedItems,
  liveJsonFeed,
} from '@/lib/data/live-article-feed';
import type { PublishedArticleSummary } from '@/lib/data/published-article';
import { DataUnavailableError } from '@/lib/data/types';

// SB12 试点订阅：翻完整个公开目录再按日期排。纯函数与翻页读取，不涉及真实后端。
const config = { url: 'http://127.0.0.1:54321', key: 'anon-key' };

const row = (slug: string, over: Partial<PublishedArticleSummary> = {}): PublishedArticleSummary => ({
  slug,
  revision: 1,
  title: `标题 ${slug}`,
  date: null,
  author: null,
  category: null,
  badge: null,
  summary: null,
  ...over,
});

// 位宽固定为 4：1050 篇时字典序和编号序一致，假后端按 slug 字典序翻页才对得上游标。
const slugs = (n: number) => Array.from({ length: n }, (_, i) => `a-${String(i + 1).padStart(4, '0')}`);

function catalog(all: PublishedArticleSummary[], status = 200) {
  const calls: { after: string | null; limit: number }[] = [];
  const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { p_after_slug: string | null; p_limit: number };
    calls.push({ after: body.p_after_slug, limit: body.p_limit });
    const rest = all
      .filter((a) => body.p_after_slug === null || a.slug > body.p_after_slug)
      .slice(0, body.p_limit);
    return new Response(JSON.stringify(rest), { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

describe('翻完整个公开目录', () => {
  it('120 篇分三页读完，游标依次是上一页最后一个 slug，每页上限 50', async () => {
    const { fetchImpl, calls } = catalog(slugs(120).map((s) => row(s)));
    const all = await listAllPublishedArticles(config, fetchImpl);
    expect(all.map((a) => a.slug)).toEqual(slugs(120));
    expect(calls).toEqual([
      { after: null, limit: 50 },
      { after: 'a-0050', limit: 50 },
      { after: 'a-0100', limit: 50 },
    ]);
  });

  it('正好 100 篇时多读一个空页才停，第一页不满就不再请求', async () => {
    const full = catalog(slugs(100).map((s) => row(s)));
    expect((await listAllPublishedArticles(config, full.fetchImpl)).length).toBe(100);
    expect(full.calls.length).toBe(3);
    const short = catalog(slugs(7).map((s) => row(s)));
    expect((await listAllPublishedArticles(config, short.fetchImpl)).length).toBe(7);
    expect(short.calls.length).toBe(1);
  });

  it('超过翻页上限时报错，不静默截断', async () => {
    const { fetchImpl, calls } = catalog(slugs(1050).map((s) => row(s)));
    await expect(listAllPublishedArticles(config, fetchImpl)).rejects.toBeInstanceOf(DataUnavailableError);
    expect(calls.length).toBe(20);
  });

  it('读取失败和旧形状回执都报错，不当成空目录', async () => {
    const failing = catalog([], 500);
    await expect(listAllPublishedArticles(config, failing.fetchImpl)).rejects.toBeInstanceOf(
      DataUnavailableError,
    );
    const oldShape = (async () =>
      new Response(JSON.stringify([{ slug: 'alpha', revision: 1, title: '甲' }]), {
        status: 200,
      })) as unknown as typeof fetch;
    await expect(listAllPublishedArticles(config, oldShape)).rejects.toBeInstanceOf(DataUnavailableError);
  });
});

describe('订阅条目排序与过滤', () => {
  it('日期换算沿用站内规则：YYYY-MM-DD 与 YYYY-MM 都按北京时间当天早 8 点', () => {
    expect(liveFeedDate('2026-03-05')?.toISOString()).toBe('2026-03-05T00:00:00.000Z');
    expect(liveFeedDate('2026-03')?.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(liveFeedDate(null)).toBeUndefined();
  });

  it('新的在前，没有日期的排最后，同一天按 slug 升序', () => {
    const items = liveFeedItems([
      row('a-old', { date: '2025-01-01' }),
      row('b-new', { date: '2026-03-05' }),
      row('c-none'),
      row('d-month', { date: '2026-03' }),
      row('e-same', { date: '2026-03-05' }),
    ]);
    expect(items.map((i) => i.slug)).toEqual(['b-new', 'e-same', 'd-month', 'a-old', 'c-none']);
    expect(items[0]).toMatchObject({ path: '/articles/live/b-new/', title: '标题 b-new' });
  });

  it('最新的文章 slug 排在最后时也不会被「只取前 50 条」漏掉', () => {
    const all = slugs(120).map((s) => row(s, { date: s === 'a-0120' ? '2026-12-01' : '2026-01-01' }));
    const items = liveFeedItems(all);
    expect(items.length).toBe(LIVE_FEED_LIMIT);
    expect(items[0]!.slug).toBe('a-0120');
  });

  it('Git 里已有的 slug 以 Git 为准，不重复收录', () => {
    const items = liveFeedItems([row('a-001'), row('a-002'), row('a-003')], new Set(['a-002']));
    expect(items.map((i) => i.slug)).toEqual(['a-001', 'a-003']);
  });
});

describe('JSON Feed 1.1', () => {
  it('有元数据的条目带日期、分类、作者和摘要；没有的条目不编造', () => {
    const items = liveFeedItems([
      row('with-meta', {
        title: '有元数据',
        date: '2026-03-05',
        author: '作者甲',
        category: '分类甲',
        summary: '一段摘要。',
      }),
      row('plain', { title: '没元数据' }),
    ]);
    const feed = JSON.parse(liveJsonFeed(items, 'http://127.0.0.1:4321')) as {
      version: string;
      feed_url: string;
      home_page_url: string;
      items: Record<string, unknown>[];
    };
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.feed_url).toBe('http://127.0.0.1:4321/articles/live/feed.json');
    expect(feed.home_page_url).toBe('http://127.0.0.1:4321/articles/live/');
    expect(feed.items[0]).toEqual({
      id: 'http://127.0.0.1:4321/articles/live/with-meta/',
      url: 'http://127.0.0.1:4321/articles/live/with-meta/',
      title: '有元数据',
      content_text: '一段摘要。',
      summary: '一段摘要。',
      date_published: '2026-03-05T00:00:00.000Z',
      tags: ['分类甲'],
      authors: [{ name: '作者甲' }],
    });
    expect(feed.items[1]).toEqual({
      id: 'http://127.0.0.1:4321/articles/live/plain/',
      url: 'http://127.0.0.1:4321/articles/live/plain/',
      title: '没元数据',
      content_text: '',
    });
  });
});
