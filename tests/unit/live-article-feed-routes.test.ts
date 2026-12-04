import { describe, expect, it } from 'vitest';
import { liveFeedResponse, type LiveFeedEnv } from '@/lib/data/live-article-feed';
import { LIVE_PREVIEW_BRANCH } from '@/lib/data/live-article-gate';

// SB12 试点订阅的响应：本机门禁、缓存与收录头、故障不伪装成空订阅。后端用假 fetch，不是真实 HTTP 路由检查。
const LOCAL = 'http://127.0.0.1:4321';
const localEnv: LiveFeedEnv = { dev: true, vercelEnv: undefined, gitRef: undefined };
const none = { date: null, author: null, category: null, badge: null, summary: null };
const row = (slug: string, over: Record<string, unknown> = {}) => ({
  slug,
  revision: 1,
  title: `标题 ${slug}`,
  ...none,
  ...over,
});

function backend(reply: (body: { p_after_slug: string | null; p_limit: number }) => Response) {
  const calls: unknown[] = [];
  const fetchImpl = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? 'null')) as { p_after_slug: string | null; p_limit: number };
    calls.push(body);
    return reply(body);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const feedUrl = (name: 'rss.xml' | 'feed.json') => new URL(`${LOCAL}/articles/live/${name}`);

describe('试点订阅响应', () => {
  it('RSS：200，不缓存、不收录，条目带链接和发布日期', async () => {
    const { fetchImpl } = backend(() =>
      json([
        row('alpha', { title: '甲', date: '2026-03-05', category: '分类甲' }),
        row('beta', { title: '乙' }),
      ]),
    );
    const response = await liveFeedResponse('rss', feedUrl('rss.xml'), localEnv, fetchImpl);
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('rss+xml');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(text).toContain(`${LOCAL}/articles/live/alpha/`);
    expect(text).toContain(`${LOCAL}/articles/live/beta/`);
    expect(text).toMatch(/<pubDate>[A-Za-z]{3}, 05 Mar 2026 00:00:00 GMT<\/pubDate>/);
    expect(text.match(/<item>/g)?.length).toBe(2);
  });

  it('JSON Feed：200，不缓存、不收录，最新的在前', async () => {
    const { fetchImpl } = backend(() =>
      json([row('alpha', { date: '2025-01-01' }), row('beta', { date: '2026-03-05' })]),
    );
    const response = await liveFeedResponse('json', feedUrl('feed.json'), localEnv, fetchImpl);
    const feed = JSON.parse(await response.text()) as { items: { url: string }[] };
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('feed+json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(feed.items.map((i) => i.url)).toEqual([
      `${LOCAL}/articles/live/beta/`,
      `${LOCAL}/articles/live/alpha/`,
    ]);
  });

  it('目录为空是 200 的空订阅，不是错误', async () => {
    const { fetchImpl } = backend(() => json([]));
    const rssText = await (await liveFeedResponse('rss', feedUrl('rss.xml'), localEnv, fetchImpl)).text();
    expect(rssText).not.toContain('<item>');
    const feed = JSON.parse(
      await (await liveFeedResponse('json', feedUrl('feed.json'), localEnv, fetchImpl)).text(),
    ) as { items: unknown[] };
    expect(feed.items).toEqual([]);
  });

  it('120 篇里最新的排在最后一页，订阅仍把它放第一，且只给 50 条', async () => {
    const all = Array.from({ length: 120 }, (_, i) => {
      const slug = `a-${String(i + 1).padStart(3, '0')}`;
      return row(slug, { date: i === 119 ? '2026-12-01' : '2026-01-01' });
    });
    const { fetchImpl } = backend((body) =>
      json(
        all.filter((a) => body.p_after_slug === null || a.slug > body.p_after_slug).slice(0, body.p_limit),
      ),
    );
    const response = await liveFeedResponse('json', feedUrl('feed.json'), localEnv, fetchImpl);
    const feed = JSON.parse(await response.text()) as { items: { url: string }[] };
    expect(feed.items.length).toBe(50);
    expect(feed.items[0]!.url).toBe(`${LOCAL}/articles/live/a-120/`);
  });

  it('门禁关闭时是 404 且不请求后端：外部主机、生产环境、预览但分支不对', async () => {
    const { fetchImpl, calls } = backend(() => json([row('alpha')]));
    const cases: [URL, LiveFeedEnv][] = [
      [new URL('https://example.com/articles/live/rss.xml'), localEnv],
      [feedUrl('rss.xml'), { dev: true, vercelEnv: 'production', gitRef: undefined }],
      [feedUrl('rss.xml'), { dev: false, vercelEnv: 'preview', gitRef: 'other-branch' }],
    ];
    for (const [url, env] of cases) {
      const response = await liveFeedResponse('rss', url, env, fetchImpl);
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe('Not found');
    }
    expect(calls).toEqual([]);
  });

  it('预览门禁开着但本机配置不是测试库时是 503，不读后端', async () => {
    const { fetchImpl, calls } = backend(() => json([row('alpha')]));
    const env: LiveFeedEnv = { dev: false, vercelEnv: 'preview', gitRef: LIVE_PREVIEW_BRANCH };
    const response = await liveFeedResponse('json', feedUrl('feed.json'), env, fetchImpl);
    expect(response.status).toBe(503);
    expect(calls).toEqual([]);
  });

  it('后端失败和旧形状回执都是 503，不伪装成空订阅', async () => {
    for (const reply of [() => json({}, 500), () => json([{ slug: 'alpha', revision: 1, title: '甲' }])]) {
      const { fetchImpl } = backend(reply);
      for (const kind of ['rss', 'json'] as const) {
        const response = await liveFeedResponse(
          kind,
          feedUrl(kind === 'rss' ? 'rss.xml' : 'feed.json'),
          localEnv,
          fetchImpl,
        );
        expect(response.status).toBe(503);
        expect(response.headers.get('cache-control')).toBe('no-store');
        expect(await response.text()).toBe('Feed unavailable');
      }
    }
  });
});
