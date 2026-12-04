import type { APIRoute } from 'astro';
import { liveFeedResponse } from '@/lib/data/live-article-feed';

// Pilot fixture only (see live-article-gate). Not the canonical feeds.
export const prerender = false;

export const GET: APIRoute = ({ url }) =>
  liveFeedResponse('json', url, {
    dev: import.meta.env.DEV,
    vercelEnv: process.env.VERCEL_ENV,
    gitRef: process.env.VERCEL_GIT_COMMIT_REF,
  });
