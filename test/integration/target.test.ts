import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parseConfig } from "../../src/core/config.js";
import { TargetRunner } from "../../src/runner.js";

// Runs against a real QNX 8.0 target (scripts/run-target.sh). Set QTE_TARGET=1 to enable.
const sampleDir = resolve(__dirname, "../../sample");
const binary = "build/thermostat_test";

describe.skipIf(process.env.QTE_TARGET !== "1")("TargetRunner on a QNX 8.0 target", () => {
  let runner: TargetRunner;

  beforeAll(async () => {
    runner = new TargetRunner(parseConfig(readFileSync(resolve(sampleDir, "qnx-tests.json"), "utf8")), sampleDir);
    await runner.build(() => {});
    await runner.deploy();
  }, 120_000);

  it("lists the suites and tests of the deployed binary with host source paths", async () => {
    const suites = await runner.list(binary);
    expect(suites.map((s) => s.name)).toEqual(["ThermostatTest", "ThermostatServerTest", "ThermostatHangTest"]);
    expect(suites[0].tests[0]).toEqual({
      id: "ThermostatTest.HeaterTurnsOnBelowLowLimit",
      name: "HeaterTurnsOnBelowLowLimit",
      file: resolve(sampleDir, "test/thermostat_test.cpp"),
      line: 18
    });
  });

  it("reports a passing test with the slog2 lines it wrote", async () => {
    const run = await runner.runTest(binary, "ThermostatServerTest.RejectsAnUnknownMessageType");
    expect(run.outcome).toBe("passed");
    expect(run.logs.map((l) => `${l.bufferSet}/${l.buffer} ${l.severity} ${l.text}`)).toEqual([
      "thermostat/control WARNING unknown message type 513 rejected",
      "thermostat/control NOTICE pulse or error on channel 1: server stops"
    ]);
  });

  it("reports a failing test with its source position and only its own log lines", async () => {
    const run = await runner.runTest(binary, "ThermostatTest.HeaterStaysOnInsideBand");
    expect(run.outcome).toBe("failed");
    expect(run.failures).toHaveLength(1);
    expect(run.failures[0].file).toBe(resolve(sampleDir, "test/thermostat_test.cpp"));
    expect(run.failures[0].line).toBe(32);
    expect(run.failures[0].message).toContain("Which is: 0");
    expect(run.logs.map((l) => l.text)).toEqual([
      "reading 18500 below low limit 19000: heater on",
      "reading 20000 above limit 19000: heater off"
    ]);
  });

  it("kills a hung test after the timeout and reports what its thread was blocked on", async () => {
    const run = await runner.runTest(binary, "ThermostatHangTest.DISABLED_WaitsForAServerThatNeverReplies");
    expect(run.outcome).toBe("timedOut");
    expect(run.threads).toHaveLength(1);
    expect(run.threads[0].state).toBe("SEND");
    expect(run.threads[0].kernelCall).toBe("msg_sendv");
  }, 30_000);

  it("deploys a new build right after a test run, while the old binary may still be busy", async () => {
    for (let round = 0; round < 3; round += 1) {
      await runner.runTest(binary, "ThermostatTest.HeaterTurnsOnBelowLowLimit");
      await runner.deploy();
    }
    expect((await runner.runTest(binary, "ThermostatTest.HeaterTurnsOnBelowLowLimit")).outcome).toBe("passed");
  }, 60_000);

  it("streams the GoogleTest output while the test runs", async () => {
    let streamed = "";
    await runner.runTest(binary, "ThermostatTest.HeaterTurnsOnBelowLowLimit", (chunk) => {
      streamed += chunk;
    });
    expect(streamed).toContain("[       OK ] ThermostatTest.HeaterTurnsOnBelowLowLimit");
  });
});
