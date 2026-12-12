export type Outcome = "passed" | "failed" | "skipped";

export interface Failure {
  file?: string;
  line?: number;
  message: string;
}

export interface TestResult {
  outcome: Outcome;
  durationMs: number;
  failures: Failure[];
}

interface RawCase {
  name: string;
  status?: string;
  result?: string;
  time?: string;
  timestamp?: string;
  failures?: { failure: string }[];
}

interface RawReport {
  testsuites: { name: string; testsuite: RawCase[] }[];
}

const POSITION = /^(.+):(\d+)\n([\s\S]*)$/;

export function parseGtestResult(text: string): Map<string, TestResult> {
  const report = readReport(text);
  const results = new Map<string, TestResult>();
  for (const suite of report.testsuites) {
    for (const test of suite.testsuite) {
      results.set(`${suite.name}.${test.name}`, toResult(test));
    }
  }
  return results;
}

function readReport(text: string): RawReport {
  try {
    const raw = JSON.parse(text) as Partial<RawReport>;
    if (Array.isArray(raw.testsuites)) {
      return raw as RawReport;
    }
  } catch {
    // reported below with the same message as a wrong shape
  }
  throw new Error("The test process left an incomplete GoogleTest result: run the test again");
}

function toResult(test: RawCase): TestResult {
  const failures = (test.failures ?? []).map((f) => toFailure(f.failure));
  return {
    outcome: outcomeOf(test, failures.length),
    durationMs: Math.round(parseFloat(test.time ?? "0") * 1000),
    failures
  };
}

function outcomeOf(test: RawCase, failureCount: number): Outcome {
  if (failureCount > 0) {
    return "failed";
  }
  return test.status === "RUN" && test.result !== "SKIPPED" ? "passed" : "skipped";
}

function toFailure(text: string): Failure {
  const match = POSITION.exec(text);
  if (match === null || match[1] === "unknown file") {
    return { message: text };
  }
  return { file: match[1], line: Number(match[2]), message: match[3] };
}
