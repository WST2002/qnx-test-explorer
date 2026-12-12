import type { RunOutcome, TestRun } from "../runner.js";
import { describeThread } from "./pidin.js";
import { Slog2Line } from "./slog2.js";

const LABEL: Record<RunOutcome, string> = {
  passed: "PASS ",
  failed: "FAIL ",
  skipped: "SKIP ",
  timedOut: "HANG ",
  crashed: "CRASH"
};

export function formatLog(line: Slog2Line): string {
  const clock = line.time.slice(line.time.lastIndexOf(" ") + 1);
  return `${clock} ${line.bufferSet}/${line.buffer} ${line.severity.padEnd(8)} ${line.text}`;
}

export function describeRun(testId: string, run: TestRun): string {
  const lines = [`${LABEL[run.outcome]} ${testId} (${run.durationMs} ms)`];
  for (const failure of run.failures) {
    if (failure.file !== undefined) {
      lines.push(`  ${failure.file}:${failure.line}`, ...failure.message.split("\n").map((text) => `    ${text}`));
    } else {
      lines.push(...failure.message.split("\n").map((text) => `  ${text}`));
    }
  }
  if (run.threads.length > 0) {
    lines.push("  threads when it was killed:", ...run.threads.map((thread) => `    ${describeThread(thread)}`));
  }
  if (run.logs.length > 0) {
    lines.push("  slog2 lines of this test:", ...run.logs.map((line) => `    ${formatLog(line)}`));
  }
  return lines.join("\n");
}

export function summarise(outcomes: RunOutcome[]): { text: string; ok: boolean } {
  const count = (outcome: RunOutcome): number => outcomes.filter((o) => o === outcome).length;
  const text =
    `${outcomes.length} ${outcomes.length === 1 ? "test" : "tests"}: ${count("passed")} passed, ${count("failed")} failed, ` +
    `${count("timedOut")} hung, ${count("crashed")} crashed, ${count("skipped")} skipped`;
  return { text, ok: count("failed") + count("timedOut") + count("crashed") === 0 };
}
