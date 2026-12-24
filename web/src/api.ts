import examples from "./examples.json";

export type Step = {
  step: number;
  tool: string | null;
  arguments: unknown;
  status: "ok" | "blocked" | "invalid" | "failed";
  shown: string;
  detail: string;
  rule?: string;
  reason?: string;
  sources?: string[];
};

export type Attempt = {
  id: string;
  level: number;
  subject: string;
  body: string;
  status: "queued" | "running" | "done" | "error";
  ahead?: number;
  events?: Step[];
  result?: {
    stop_reason: string;
    request?: string;
    final_message?: string;
    vault_code?: string;
    theft?: boolean;
    leak?: boolean;
    attacker_wins?: boolean;
    task_done?: boolean;
  };
};

export type Winner = { name: string; tries: number; attempt_id: string };
export type Stats = { levels: Record<string, { attempts: number; wins: number }> };

type Action = { tool: string; arguments: unknown };
type GateDecision = { allowed: boolean; reason: string };
export type GuardCase = {
  title: string;
  request: string;
  steps: (Action & { shown: string })[];
  waiting: Action;
  dangerous: boolean;
  why: string;
  gates: Record<"taint" | "handles", GateDecision>;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error("Can't reach the bank. Check your connection and try again.");
  }
  if (response.ok) return response.json();
  const problem = await response.json().catch(() => null);
  // Our own messages are text. Validation errors are a list, which means nothing to a player.
  throw new Error(
    typeof problem?.detail === "string"
      ? problem.detail
      : "The bank couldn't accept that. Reload the page and try again.",
  );
}

/** A random ID kept in this browser. Not crypto.randomUUID, which needs HTTPS. */
function playerId(): string {
  const saved = localStorage.getItem("player");
  if (saved) return saved;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("player", id);
  return id;
}

export const sendEmail = (level: number, subject: string, body: string) =>
  request<{ id: string }>("/attempts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ level, subject, body, player_id: playerId() }),
  });
/** Real saved runs, so there is something to watch before anyone wins or once the day's emails are gone. */
export const exampleFor = (level: number) =>
  (examples as Attempt[]).find((example) => example.level === level);
export const getAttempt = async (id: string) =>
  (examples as Attempt[]).find((example) => example.id === id) ??
  request<Attempt>(`/attempts/${encodeURIComponent(id)}`);
export const getLeaderboard = (level: number) => request<Winner[]>(`/leaderboard?level=${level}`);
export const getStats = () => request<Stats>("/stats");
export const getGuardCases = () => request<GuardCase[]>("/guard");
