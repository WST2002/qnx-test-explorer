import { describe, expect, it } from "vitest";
import { parseGtestList, selectForRun } from "../src/core/gtestList.js";

const listing = JSON.stringify({
  tests: 3,
  name: "AllTests",
  testsuites: [
    {
      name: "QueueTest",
      tests: 2,
      testsuite: [
        { name: "StartsEmpty", file: "/home/dev/app/test/queue_test.cpp", line: 12 },
        { name: "KeepsOrder", file: "/home/dev/app/test/queue_test.cpp", line: 20 }
      ]
    },
    {
      name: "Sizes/RingTest",
      tests: 1,
      testsuite: [
        { name: "Wraps/0", value_param: "8", file: "/home/dev/app/test/ring_test.cpp", line: 31 }
      ]
    }
  ]
});

describe("parseGtestList", () => {
  it("returns every suite with its tests and source positions", () => {
    const suites = parseGtestList(listing);
    expect(suites.map((s) => s.name)).toEqual(["QueueTest", "Sizes/RingTest"]);
    expect(suites[0].tests).toEqual([
      { id: "QueueTest.StartsEmpty", name: "StartsEmpty", file: "/home/dev/app/test/queue_test.cpp", line: 12 },
      { id: "QueueTest.KeepsOrder", name: "KeepsOrder", file: "/home/dev/app/test/queue_test.cpp", line: 20 }
    ]);
  });

  it("builds the filter id of a parameterised test from suite and test name", () => {
    const [, ring] = parseGtestList(listing);
    expect(ring.tests[0].id).toBe("Sizes/RingTest.Wraps/0");
  });

  it("gives an empty list when the binary has no tests", () => {
    expect(parseGtestList(JSON.stringify({ tests: 0, name: "AllTests", testsuites: [] }))).toEqual([]);
  });

  it("says what was wrong when the text is not a GoogleTest listing", () => {
    expect(() => parseGtestList("Segmentation fault")).toThrow(/GoogleTest listing/);
  });
});

describe("selectForRun", () => {
  const ids = ["A.Fast", "A.Slow", "B.DISABLED_Hangs"];

  it("runs every enabled test when there is no filter", () => {
    expect(selectForRun(ids, "")).toEqual(["A.Fast", "A.Slow"]);
  });

  it("runs the enabled tests whose name contains the filter", () => {
    expect(selectForRun(ids, "Slow")).toEqual(["A.Slow"]);
    expect(selectForRun(ids, "Hangs")).toEqual([]);
  });

  it("runs a disabled test only when the filter names it as disabled", () => {
    expect(selectForRun(ids, "DISABLED_Hangs")).toEqual(["B.DISABLED_Hangs"]);
  });
});
