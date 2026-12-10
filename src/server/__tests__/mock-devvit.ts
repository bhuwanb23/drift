/**
 * DRIFT — in-memory stand-ins for @devvit/web/server (route verification)
 * -----------------------------------------------------------------------
 * Bundled IN PLACE of '@devvit/web/server' by esbuild's --alias flag when
 * building routes-verify.ts — production code never imports this file and
 * carries zero test hooks. Implements only the methods the routes/services
 * actually call; anything else fails loudly at runtime if reached.
 *
 * Not part of the shipped app (runbook 18).
 */
import type * as DevvitServer from '@devvit/web/server';

type RealRedis = typeof DevvitServer.redis;
type RealReddit = typeof DevvitServer.reddit;
type RealContext = typeof DevvitServer.context;

type ZRow = { member: string; score: number };

function createMockRedis() {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  /** Records expire() calls so tests can assert the 8-day TTLs. */
  const expirations = new Map<string, number>();

  const hashFor = (key: string): Map<string, string> => {
    let map = hashes.get(key);
    if (!map) {
      map = new Map<string, string>();
      hashes.set(key, map);
    }
    return map;
  };

  const zsetFor = (key: string): Map<string, number> => {
    let map = zsets.get(key);
    if (!map) {
      map = new Map<string, number>();
      zsets.set(key, map);
    }
    return map;
  };

  const rowsFor = (key: string): ZRow[] => {
    const map = zsets.get(key);
    if (!map) return [];
    const rows: ZRow[] = [...map.entries()].map(([member, score]) => ({ member, score }));
    // Redis ordering: score asc, ties lexicographic asc.
    rows.sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0));
    return rows;
  };

  return {
    strings,
    hashes,
    zsets,
    expirations,
    reset(): void {
      strings.clear();
      hashes.clear();
      zsets.clear();
      expirations.clear();
    },
    async get(key: string): Promise<string | undefined> {
      return strings.get(key);
    },
    async set(key: string, value: string): Promise<string> {
      const previous = strings.get(key) ?? '';
      strings.set(key, value);
      return previous;
    },
    async del(key: string): Promise<number> {
      const had = strings.delete(key) || hashes.delete(key) || zsets.delete(key);
      expirations.delete(key);
      return had ? 1 : 0;
    },
    async exists(key: string): Promise<number> {
      return strings.has(key) || hashes.has(key) || zsets.has(key) ? 1 : 0;
    },
    async expire(key: string, seconds: number): Promise<void> {
      expirations.set(key, seconds);
    },
    async hGet(key: string, field: string): Promise<string | undefined> {
      return hashes.get(key)?.get(field);
    },
    async hSetNX(key: string, field: string, value: string): Promise<number> {
      const hash = hashes.get(key) ?? new Map<string, string>();
      if (hash.has(field)) return 0;
      hash.set(field, value);
      hashes.set(key, hash);
      return 1;
    },
    async hSet(key: string, fields: Record<string, string>): Promise<number> {
      const map = hashFor(key);
      let added = 0;
      for (const [field, value] of Object.entries(fields)) {
        if (!map.has(field)) added += 1;
        map.set(field, value);
      }
      return added;
    },
    async hGetAll(key: string): Promise<Record<string, string>> {
      const map = hashes.get(key);
      return map ? Object.fromEntries(map) : {};
    },
    async hIncrBy(key: string, field: string, value: number): Promise<number> {
      const map = hashFor(key);
      const current = parseInt(map.get(field) ?? '0', 10);
      const next = (Number.isFinite(current) ? current : 0) + value;
      map.set(field, String(next));
      return next;
    },
    async zAdd(key: string, ...members: { score: number; member: string }[]): Promise<number> {
      const map = zsetFor(key);
      let added = 0;
      for (const entry of members) {
        if (!map.has(entry.member)) added += 1;
        map.set(entry.member, entry.score);
      }
      return added;
    },
    async zCard(key: string): Promise<number> {
      return zsets.get(key)?.size ?? 0;
    },
    async zScore(key: string, member: string): Promise<number | undefined> {
      return zsets.get(key)?.get(member);
    },
    async zRange(
      key: string,
      start: number,
      stop: number,
      options?: { by: 'score' | 'lex' | 'rank'; reverse?: boolean }
    ): Promise<ZRow[]> {
      let rows = rowsFor(key);
      if (options?.reverse) rows = [...rows].reverse();
      const length = rows.length;
      const from = start < 0 ? Math.max(length + start, 0) : start;
      const to = stop < 0 ? length + stop : Math.min(stop, length - 1);
      if (from > to) return [];
      return rows.slice(from, to + 1);
    },
  };
}

export type MockRedis = ReturnType<typeof createMockRedis>;
export const mockRedis: MockRedis = createMockRedis();
export const redis = mockRedis as unknown as RealRedis;

function createMockReddit() {
  // Simulates the server context's current user — routes derive identity
  // from getCurrentUsername(), tests switch it per scenario.
  let currentUsername: string | undefined;
  return {
    submitCount: 0,
    lastTitle: '',
    /** Every comment posted this run — Phase 10 asserts text + target id. */
    comments: [] as { id: string; text: string }[],
    /** One-shot failure injection for the non-critical community actions. */
    failNextPost: false,
    failNextComment: false,
    setCurrentUsername(name: string | undefined): void {
      currentUsername = name;
    },
    async submitCustomPost(opts: { title: string; subredditName?: string }) {
      if (this.failNextPost) {
        this.failNextPost = false;
        throw new Error('mock: submitCustomPost failed');
      }
      this.submitCount += 1;
      this.lastTitle = opts.title;
      const sub = opts.subredditName ?? 'unknown';
      // First call keeps the legacy id (Phase 4 assertions); later calls
      // get unique ids so "which post" assertions are meaningful.
      const id =
        this.submitCount === 1 ? 'mockpost123' : `mockpost123_${this.submitCount}`;
      return {
        id,
        url: `https://www.reddit.com/r/${sub}/comments/${id}`,
      };
    },
    async submitComment(opts: { id: string; text: string }) {
      if (this.failNextComment) {
        this.failNextComment = false;
        throw new Error('mock: submitComment failed');
      }
      this.comments.push({ id: opts.id, text: opts.text });
      return { id: `mockcomment_${this.comments.length}` };
    },
    async getCurrentUsername(): Promise<string | undefined> {
      return currentUsername;
    },
  };
}

export const mockReddit = createMockReddit();
export const reddit = mockReddit as unknown as RealReddit;

export const mockContext = {
  subredditName: 'drift_v2_dev2',
  postId: 'mockpost0',
  username: 'mockuser',
};
export const context = mockContext as unknown as RealContext;
