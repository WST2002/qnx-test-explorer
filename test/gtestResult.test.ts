import { describe, expect, it } from "vitest";
import { parseGtestResult } from "../src/core/gtestResult.js";

const report = JSON.stringify({
  tests: 3,
  failures: 1,
  testsuites: [
    {
      name: "QueueTest",
      testsuite: [
        { name: "StartsEmpty", status: "RUN", result: "COMPLETED", time: "0.002s", timestamp: "2026-12-12T13:05:01Z" },
        {
          name: "KeepsOrder",
          status: "RUN",
          result: "COMPLETED",
          time: "0.015s",
          timestamp: "2026-12-12T13:05:01Z",
          failures: [
            {
              failure: "/home/dev/app/test/queue_test.cpp:24\nExpected equality of these values:\n  q.pop()\n    Which is: 2\n  1",
              type: ""
            }
          ]
        },
        { name: "DISABLED_Slow", status: "NOTRUN", result: "SUPPRESSED", time: "0s", timestamp: "2026-12-12T13:05:01Z" }
      ]
    }
  ]
});

describe("parseGtestResult", () => {
  it("marks a test without failures as passed and keeps its duration in ms", () => {
    const results = parseGtestResult(report);
    expect(results.get("QueueTest.StartsEmpty")).toEqual({
      outcome: "passed",
      durationMs: 2,
      failures: []
    });
  });

  it("splits a failure into file, line and message", () => {
    const failed = parseGtestResult(report).get("QueueTest.KeepsOrder");
    expect(failed?.outcome).toBe("failed");
    expect(failed?.durationMs).toBe(15);
    expect(failed?.failures).toEqual([
      {
        file: "/home/dev/app/test/queue_test.cpp",
        line: 24,
        message: "Expected equality of these values:\n  q.pop()\n    Which is: 2\n  1"
      }
    ]);
  });

  it("marks a test that did not run as skipped", () => {
    expect(parseGtestResult(report).get("QueueTest.DISABLED_Slow")?.outcome).toBe("skipped");
  });

  it("keeps a failure that has no source position", () => {
    const text = JSON.stringify({
      testsuites: [
        {
          name: "S",
          testsuite: [{ name: "T", status: "RUN", result: "COMPLETED", time: "0s", failures: [{ failure: "unknown file\nC++ exception", type: "" }] }]
        }
      ]
    });
    expect(parseGtestResult(text).get("S.T")?.failures).toEqual([{ message: "unknown file\nC++ exception" }]);
  });

  it("says so when the result file was cut off", () => {
    expect(() => parseGtestResult(report.slice(0, 80))).toThrow(/incomplete GoogleTest result/);
  });
});
