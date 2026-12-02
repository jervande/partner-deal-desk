import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Minimal tracing: one JSON line per tool call in traces/YYYY-MM-DD.jsonl.
 * Enough to answer "what did the agent do, for whom, with which input, and did it fail?"
 *
 * Important: an MCP server on stdio uses stdout for the protocol itself.
 * Never console.log() in this project; it would corrupt the messages. Use a file or stderr.
 */
export interface TraceEvent {
  ts: string;
  actor: string;
  role: string;
  tool: string;
  args: unknown;
  ok: boolean;
  ms: number;
  result?: unknown;
  error?: string;
}

export class Tracer {
  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  write(e: TraceEvent): void {
    const file = join(this.dir, `${e.ts.slice(0, 10)}.jsonl`);
    appendFileSync(file, JSON.stringify(e) + "\n");
  }
}
