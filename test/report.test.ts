import { describe, expect, it } from "vitest";
import { describeRun, summarise } from "../src/core/report.js";
import { TestRun } from "../src/runner.js";

const base: TestRun = { outcome: "passed", durationMs: 3, failures: [], logs: [], output: "", threads: [] };
const log = { time: "Dec 12 13:14:56.827", bufferSet: "thermostat", pid: 7, buffer: "control", code: 2, severity: "INFO", text: "heater off" };

describe("describeRun", () => {
  it("gives a passed test one line with its duration", () => {
    expect(describeRun("A.B", base)).toBe("PASS  A.B (3 ms)");
  });

  it("lists the slog2 lines a test wrote under its result", () => {
    expect(describeRun("A.B", { ...base, logs: [log] })).toBe(
      ["PASS  A.B (3 ms)", "  slog2 lines of this test:", "    13:14:56.827 thermostat/control INFO     heater off"].join("\n")
    );
  });

  it("shows where a test failed and the message", () => {
    const run: TestRun = { ...base, outcome: "failed", failures: [{ file: "/app/test/t.cpp", line: 32, message: "Expected: 1\nWhich is: 0" }] };
    expect(describeRun("A.B", run)).toBe(["FAIL  A.B (3 ms)", "  /app/test/t.cpp:32", "    Expected: 1", "    Which is: 0"].join("\n"));
  });

  it("explains what each thread of a hung test was blocked on", () => {
    const run: TestRun = {
      ...base,
      outcome: "timedOut",
      durationMs: 5010,
      failures: [{ message: "No result after 5 s: the test process was killed" }],
      threads: [{ tid: 1, name: "1", state: "SEND", blockedOn: "42", kernelCall: "msg_sendv" }]
    };
    expect(describeRun("A.B", run)).toBe(
      [
        "HANG  A.B (5010 ms)",
        "  No result after 5 s: the test process was killed",
        "  threads when it was killed:",
        "    thread 1: SEND-blocked, its message to pid 42 was not received yet (last kernel call msg_sendv)"
      ].join("\n")
    );
  });

  it("marks a crashed and a skipped test", () => {
    expect(describeRun("A.B", { ...base, outcome: "crashed", failures: [{ message: "ended with exit code 139" }] })).toBe(
      "CRASH A.B (3 ms)\n  ended with exit code 139"
    );
    expect(describeRun("A.B", { ...base, outcome: "skipped" })).toBe("SKIP  A.B (3 ms)");
  });
});

describe("summarise", () => {
  it("counts the outcomes and says whether the run is green", () => {
    expect(summarise(["passed", "passed", "failed", "timedOut", "skipped"])).toEqual({
      text: "5 tests: 2 passed, 1 failed, 1 hung, 0 crashed, 1 skipped",
      ok: false
    });
    expect(summarise(["timedOut"]).text).toBe("1 test: 0 passed, 0 failed, 1 hung, 0 crashed, 0 skipped");
    expect(summarise(["passed", "skipped"])).toEqual({ text: "2 tests: 1 passed, 0 failed, 0 hung, 0 crashed, 1 skipped", ok: true });
  });
});
