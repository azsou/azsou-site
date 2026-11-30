import rss from '@astrojs/rss';
import { toDate } from '../dates';
import { classifySupabaseUrl, supabaseConfig } from '../supabase-config';
import { liveArticleGate } from './live-article-gate';
import { listPublishedArticles, type PublishedArticleSummary } from './published-article';
import { DataUnavailableError } from './types';

// 试点订阅：只读公开目录，不碰正式订阅。目录按 slug 翻页，所以要翻完再按日期排，
// 否则「只取第一页再排序」会漏掉 slug 靠后的最新文章。
const PAGE_SIZE = 50;
const MAX_PAGES = 20;
export const LIVE_FEED_LIMIT = 50;

export interface LiveFeedItem {
  slug: string;
  title: string;
  path: string;
  date: string | null;
  author: string | null;
  category: string | null;
  badge: string | null;
  summary: string | null;
}

export interface LiveFeedEnv {
  dev: boolean;
  vercelEnv: string | undefined;
  gitRef: string | undefined;
}

export async function listAllPublishedArticles(
  config: { url: string; key: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PublishedArticleSummary[]> {
  const all: PublishedArticleSummary[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rows: PublishedArticleSummary[] = await listPublishedArticles(config, after, PAGE_SIZE, fetchImpl);
    all.push(...rows);
    if (rows.length < PAGE_SIZE) return all;
    after = rows[rows.length - 1]!.slug;
  }
  throw new DataUnavailableError('文章目录超过订阅读取上限', { kind: 'bad-response', status: 200 });
}

// date 是原始发布日期（与现有订阅一致）；没有日期的条目照样收录但不写日期。
export const liveFeedDate = (date: string | null): Date | undefined => (date ? toDate(date) : undefined);

const stamp = (item: LiveFeedItem) => (item.date ? toDate(item.date).getTime() : -Infinity);

// 新的在前；没有日期的排最后；同时间按 slug 升序，结果稳定。Git 里已有的 slug 以 Git 为准，不重复收录。
export function liveFeedItems(
  articles: readonly PublishedArticleSummary[],
  gitSlugs: ReadonlySet<string> = new Set(),
  limit: number = LIVE_FEED_LIMIT,
): LiveFeedItem[] {
  return articles
    .filter((a) => !gitSlugs.has(a.slug))
    .map((a) => ({
      slug: a.slug,
      title: a.title,
      path: `/articles/live/${a.slug}/`,
      date: a.date,
      author: a.author,
      category: a.category,
      badge: a.badge,
      summary: a.summary,
    }))
    .sort((a, b) => stamp(b) - stamp(a) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, limit);
}

export function liveJsonFeed(items: readonly LiveFeedItem[], origin: string): string {
  const abs = (path: string) => new URL(path, origin).toString();
  return JSON.stringify({
    version: 'https://jsonfeed.org/version/1.1',
    title: '已发布文章（本机试点）',
    home_page_url: abs('/articles/live/'),
    feed_url: abs('/articles/live/feed.json'),
    language: 'zh-CN',
    items: items.map((it) => ({
      id: abs(it.path),
      url: abs(it.path),
      title: it.title,
      content_text: it.summary ?? '',
      ...(it.summary ? { summary: it.summary } : {}),
      ...(it.date ? { date_published: toDate(it.date).toISOString() } : {}),
      ...(it.category ? { tags: [it.category] } : {}),
      ...(it.author ? { authors: [{ name: it.author }] } : {}),
    })),
  });
}

type LiveFeedLoad = { status: 200; items: LiveFeedItem[] } | { status: 404 | 503 };

async function loadLiveFeed(
  env: LiveFeedEnv,
  hostname: string,
  fetchImpl: typeof fetch,
): Promise<LiveFeedLoad> {
  const gate = liveArticleGate({ hostname, ...env });
  if (!gate.open) return { status: 404 };
  try {
    const config = supabaseConfig();
    if (classifySupabaseUrl(config.url)?.target !== gate.target) return { status: 503 };
    const noRedirect: typeof fetch = (input, init) => fetchImpl(input, { ...init, redirect: 'error' });
    return { status: 200, items: liveFeedItems(await listAllPublishedArticles(config, noRedirect)) };
  } catch {
    return { status: 503 };
  }
}

const GUARD_HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };

export async function liveFeedResponse(
  kind: 'rss' | 'json',
  url: URL,
  env: LiveFeedEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const loaded = await loadLiveFeed(env, url.hostname, fetchImpl);
  if (loaded.status !== 200) {
    return new Response(loaded.status === 404 ? 'Not found' : 'Feed unavailable', {
      status: loaded.status,
      headers: { ...GUARD_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (kind === 'json') {
    return new Response(liveJsonFeed(loaded.items, url.origin), {
      status: 200,
      headers: { ...GUARD_HEADERS, 'Content-Type': 'application/feed+json; charset=utf-8' },
    });
  }
  const response = await rss({
    title: '已发布文章（本机试点）',
    description: '测试库里已发布的文章，仅用于验收',
    site: url.origin,
    customData: '<language>zh-cn</language>',
    items: loaded.items.map((it) => {
      const pubDate = liveFeedDate(it.date);
      const categories = [it.category, it.badge].filter((v): v is string => Boolean(v));
      return {
        title: it.title,
        link: it.path,
        ...(pubDate ? { pubDate } : {}),
        ...(it.summary ? { description: it.summary } : {}),
        ...(categories.length ? { categories } : {}),
        ...(it.author ? { author: it.author } : {}),
      };
    }),
  });
  for (const [name, value] of Object.entries(GUARD_HEADERS)) response.headers.set(name, value);
  response.headers.set('Content-Type', 'application/rss+xml; charset=utf-8');
  return response;
}
