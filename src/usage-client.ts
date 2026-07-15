import { readFile } from "node:fs/promises";

export type UsageSnapshot = {
  fiveHourRemaining: number;
  sevenDayRemaining: number;
  fiveHourResetsAt: string | null;
  sevenDayResetsAt: string | null;
};
export type UsageErrorKind = "no-file" | "token" | "api" | "rate-limited";
export type UsageError = { kind: UsageErrorKind };

export class UsageClientError extends Error {
  constructor(public kind: UsageErrorKind, message: string, public retryAfterSeconds?: number) {
    super(message);
    this.name = "UsageClientError";
  }
}

export function parseCredentials(json: string): string {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new UsageClientError("token", "credentials is not valid JSON (token)");
  }
  const token = (data as any)?.claudeAiOauth?.accessToken;
  if (typeof token !== "string" || token.length === 0) {
    throw new UsageClientError("token", "accessToken not found (token)");
  }
  return token;
}

function toRemaining(utilization: unknown): number {
  if (typeof utilization !== "number" || Number.isNaN(utilization)) {
    throw new UsageClientError("api", "utilization missing in usage response");
  }
  return Math.round(Math.min(100, Math.max(0, 100 - utilization)));
}

function toResetsAt(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function parseUsageResponse(body: unknown): UsageSnapshot {
  const b = body as any;
  return {
    fiveHourRemaining: toRemaining(b?.five_hour?.utilization),
    sevenDayRemaining: toRemaining(b?.seven_day?.utilization),
    fiveHourResetsAt: toResetsAt(b?.five_hour?.resets_at),
    sevenDayResetsAt: toResetsAt(b?.seven_day?.resets_at)
  };
}

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";

export async function fetchUsage(credentialsPath: string): Promise<UsageSnapshot> {
  let json: string;
  try {
    json = await readFile(credentialsPath, "utf8");
  } catch (e) {
    throw new UsageClientError("no-file", `cannot read ${credentialsPath}: ${e}`);
  }
  const token = parseCredentials(json);
  let res: Response;
  try {
    res = await fetch(USAGE_URL, {
      headers: {
        Authorization: `Bearer ${token}`,
        "anthropic-beta": "oauth-2025-04-20"
      }
    });
  } catch (e) {
    throw new UsageClientError("api", `network error: ${e}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new UsageClientError("token", `auth failed: ${res.status}`);
  }
  if (res.status === 429) {
    const header = res.headers.get("Retry-After");
    const retryAfterSeconds = header !== null && /^\d+$/.test(header) ? parseInt(header, 10) : undefined;
    throw new UsageClientError("rate-limited", "usage API returned 429", retryAfterSeconds);
  }
  if (!res.ok) {
    throw new UsageClientError("api", `usage API returned ${res.status}`);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    throw new UsageClientError("api", `usage API returned non-JSON body: ${e}`);
  }
  return parseUsageResponse(body);
}
