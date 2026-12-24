import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { context, createServer, getServerPort, reddit, redis, settings } from '@devvit/web/server';
import type { UiResponse } from '@devvit/web/shared';
import { DURATIONS, SWATCHES, isState, type Poll, type PollView } from '../shared/poll';

const app = new Hono();
const BLOCKED = /\b(elections?|vote for|party|candidate|bjp|congress|inc|aap|tmc|dmk|sp|bsp|modi|rahul|chief minister|prime minister)\b/i;

async function isMod() {
  const username = await reddit.getCurrentUsername();
  if (!username) return false;
  return (await reddit.getModerators({ subredditName: context.subredditName, username }).all()).length > 0;
}
// Vote changing is for moderators on test subreddits only (name ends in _dev)
const canRevote = async () => context.subredditName.endsWith('_dev') && (await isMod());

type Draft = { question?: string; options?: string[]; colors?: string[]; duration?: string; asUser?: boolean };
async function createPoll(d: Draft) {
  const question = (d.question ?? '').trim().slice(0, 140);
  const rows = (d.options ?? [])
    .map((o, i) => [String(o ?? '').trim().slice(0, 40), d.colors?.[i] ?? ''] as const)
    .filter(([o]) => o)
    .slice(0, 10);
  const options = rows.map(([o]) => o);
  const colors = rows.map(([, c], i) => (SWATCHES.includes(c) ? c : SWATCHES[i]!));
  if (!question || options.length < 2) return { error: 'Add a question and at least 2 options' };
  if (BLOCKED.test([question, ...options].join(' '))) return { error: 'Election and party polls are turned off' };
  const hours = DURATIONS[d.duration as keyof typeof DURATIONS] ?? 24;
  const post = await reddit.submitCustomPost({
    title: question,
    ...(d.asUser ? { runAs: 'USER' as const, userGeneratedContent: { text: [question, ...options].join('\n') } } : {}),
  });
  await redis.set(`poll:${post.id}`, JSON.stringify({ question, options, colors, endsAt: Date.now() + hours * 3_600_000 }));
  return { url: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` };
}

async function view(postId: string): Promise<PollView | null> {
  const raw = await redis.get(`poll:${postId}`);
  if (!raw) return null;
  const poll: Poll = JSON.parse(raw);
  const { userId } = context;
  const counts: Record<string, number[]> = {};
  for (const [key, n] of Object.entries(await redis.hGetAll(`counts:${postId}`))) {
    const [state = '', i] = key.split(':');
    (counts[state] ??= poll.options.map(() => 0))[Number(i)] = Number(n);
  }
  const mine = userId ? await redis.hGet(`voters:${postId}`, userId) : undefined;
  const home = userId ? await redis.get(`home:${userId}`) : undefined;
  return {
    ...poll,
    counts,
    home: home ?? null,
    voted: mine === undefined ? null : Number(mine.split('|').pop()),
    canRevote: await canRevote(),
    loggedIn: Boolean(userId),
  };
}

app.get('/api/poll', async (c) => {
  const data = context.postId ? await view(context.postId) : null;
  return data ? c.json(data) : c.json({ error: 'Poll not found' }, 404);
});

app.post('/api/vote', async (c) => {
  const { postId, userId } = context;
  if (!userId) return c.json({ error: 'Log in to vote' }, 401);
  const poll = postId ? await view(postId) : null;
  if (!postId || !poll) return c.json({ error: 'Poll not found' }, 404);
  const { option, state } = await c.req.json<{ option: number; state: string }>();
  if (!Number.isInteger(option) || !poll.options[option]) return c.json({ error: 'Pick an option' }, 400);
  if (poll.endsAt && Date.now() > poll.endsAt) return c.json({ error: 'This poll has closed' }, 400);
  if (!isState(state)) return c.json({ error: 'Pick your state' }, 400);
  await redis.set(`home:${userId}`, state);
  const voters = `voters:${postId}`;
  const value = `${state}|${option}`;
  let counted = Boolean(await redis.hSetNX(voters, userId, value));
  if (!counted && poll.canRevote) {
    const prev = (await redis.hGet(voters, userId))!;
    const old = prev.includes('|') ? prev.split('|') : [poll.home ?? state, prev];
    await redis.hIncrBy(`counts:${postId}`, `${old[0]}:${old[1]}`, -1);
    await redis.hSet(voters, { [userId]: value });
    counted = true;
  }
  if (counted) await redis.hIncrBy(`counts:${postId}`, `${state}:${option}`, 1);
  return c.json(await view(postId));
});

app.post('/api/polls', async (c) => {
  const { userId } = context;
  if (!userId) return c.json({ error: 'Log in to create a poll' }, 401);
  const mod = await isMod();
  const key = `made:${userId}:${new Date().toISOString().slice(0, 10)}`;
  if (!mod) {
    if ((await settings.get('allowUserPolls')) === false) return c.json({ error: 'Only moderators can create polls here' }, 403);
    const limit = Number((await settings.get('dailyLimit')) ?? 3);
    if (Number((await redis.get(key)) ?? 0) >= limit) return c.json({ error: 'Daily poll limit reached' }, 429);
  }
  const made = await createPoll(await c.req.json<Draft>());
  if (made.url) {
    await redis.incrBy(key, 1);
    await redis.expire(key, 2 * 86_400);
  }
  return c.json(made, made.url ? 200 : 400);
});

app.post('/internal/triggers/post-delete', async (c) => {
  const { postId } = await c.req.json<{ postId?: string }>();
  if (postId) await redis.del(`poll:${postId}`, `counts:${postId}`, `voters:${postId}`);
  return c.json({});
});

app.post('/internal/menu/new-poll', async (c) => {
  const post = await reddit.submitCustomPost({ title: 'Create a state map poll' });
  await redis.set(`poll:${post.id}`, JSON.stringify({ question: 'Create a state map poll', options: [], starter: true }));
  return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` });
});

serve({ fetch: app.fetch, createServer, port: getServerPort() });
