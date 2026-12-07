/**
 * The caller's CAD requests and credits, as little as Ruby may know (owner, 2026-12-07): type, submitted time,
 * state and the three credit numbers. Every value is built here from a fixed set, so no id, workflow name,
 * phase or error text can reach her. Anything that cannot be read is null, never an empty list: she then says
 * she cannot see the status instead of guessing.
 */
import { authenticatedFetch } from '@/lib/authenticated-fetch';

export const ACCOUNT_CAD_WORKFLOWS = [
  'jewelry_cad_generate',
  'jewelry_cad_improve',
  'ring_cad_generate',
  'ring_cad_improve',
  'ring_cad_nurbs_v1',
] as const;

export const ACCOUNT_TIMEOUT_MS = 2500;
const PER_WORKFLOW = 20;
const MAX_REQUESTS = 10;
const HOUR_MS = 3_600_000;

export type CadState = 'in progress' | 'ready' | 'not completed';

export interface CadRequestFact {
  type: string;
  submitted: string;
  state: CadState;
  over_24_hours: boolean;
}

export interface AccountCredits {
  balance: number;
  reserved: number;
  available: number;
}

export interface AccountSnapshot {
  cad_requests: CadRequestFact[] | null;
  credits: AccountCredits | null;
}

interface RawRun {
  name?: string;
  status?: string;
  started_at?: string | null;
  created_at?: string | null;
  input?: Record<string, unknown> | null;
}

const STATES: Record<string, CadState> = {
  running: 'in progress',
  completed: 'ready',
  failed: 'not completed',
  cancelled: 'not completed',
  budget_exhausted: 'not completed',
};
const PIECES = ['ring', 'necklace', 'bracelet', 'earring'];

/** The backend sends its times without a zone; they are UTC. */
function timeOf(raw: unknown): number {
  if (typeof raw !== 'string' || !raw) return NaN;
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(raw) ? raw : `${raw}Z`);
}

function ago(ms: number): string {
  const hours = Math.floor(ms / HOUR_MS);
  if (hours < 1) return 'less than an hour ago';
  if (hours < 48) return `about ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return `about ${Math.floor(hours / 24)} days ago`;
}

export function cadRequestFact(run: RawRun, now = new Date()): CadRequestFact | null {
  const state = STATES[run.status ?? ''];
  const at = timeOf(run.started_at ?? run.created_at);
  if (!state || Number.isNaN(at)) return null;
  const name = run.name ?? '';
  const stated = String(run.input?.jewelry_type ?? '');
  const piece = PIECES.includes(stated) ? stated : name.startsWith('ring_') ? 'ring' : 'jewelry';
  const age = Math.max(0, now.getTime() - at);
  return {
    type: `${piece} CAD${name.endsWith('_improve') ? ' revision' : ''}`,
    submitted: ago(age),
    state,
    over_24_hours: age > 24 * HOUR_MS,
  };
}

async function readRequests(now: Date): Promise<CadRequestFact[] | null> {
  const lists = await Promise.all(
    ACCOUNT_CAD_WORKFLOWS.map(async (name) => {
      const res = await authenticatedFetch(`/api/history/workflows/me?workflow_name=${name}&limit=${PER_WORKFLOW}&offset=0`);
      if (!res.ok) throw new Error('history_failed');
      const data = await res.json();
      const runs = Array.isArray(data) ? data : data?.workflows;
      if (!Array.isArray(runs)) throw new Error('history_failed');
      // Filtered again here, in case the filter is ever ignored.
      return (runs as RawRun[]).filter((r) => r?.name === name);
    }),
  );
  const runs = lists.flat().sort((a, b) => timeOf(b.started_at ?? b.created_at) - timeOf(a.started_at ?? a.created_at));
  const facts = runs.map((r) => cadRequestFact(r, now));
  // One run we cannot read could be the one they ask about, so the whole list is then unknown.
  if (facts.some((f) => !f)) return null;
  const known = facts as CadRequestFact[];
  const running = known.filter((f) => f.state === 'in progress');
  return [...running, ...known.filter((f) => f.state !== 'in progress')].slice(0, MAX_REQUESTS);
}

async function readCredits(): Promise<AccountCredits | null> {
  const res = await authenticatedFetch('/api/credits/balance/me');
  if (!res.ok) return null;
  const data = await res.json();
  const { balance, reserved, available } = data ?? {};
  return [balance, reserved, available].every(Number.isInteger) ? { balance, reserved, available } : null;
}

function within<T>(work: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([work.catch(() => null), late]).finally(() => clearTimeout(timer));
}

/** Both halves at once, each failing on its own; never throws and never holds the call up. */
export async function fetchAccount({ timeoutMs = ACCOUNT_TIMEOUT_MS, now = new Date() } = {}): Promise<AccountSnapshot> {
  const [cad_requests, credits] = await Promise.all([within(readRequests(now), timeoutMs), within(readCredits(), timeoutMs)]);
  return { cad_requests, credits };
}
