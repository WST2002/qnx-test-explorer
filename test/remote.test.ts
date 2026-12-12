import { describe, expect, it } from "vitest";
import { buildInstallCommand, buildRunCommand, createTestOutputFilter, parseRunOutput, readPid } from "../src/core/remote.js";

describe("buildRunCommand", () => {
  const command = buildRunCommand({ remoteDir: "/data/qte/app", binary: "thermostat_test", filter: "ThermostatTest.HeaterStaysOnInsideBand" });

  it("runs one test in its own process from the remote folder with the deployed libraries", () => {
    expect(command).toContain("cd '/data/qte/app'");
    expect(command).toContain("LD_LIBRARY_PATH='/data/qte/app/lib':$LD_LIBRARY_PATH");
    expect(command).toContain("./'thermostat_test' --gtest_filter='ThermostatTest.HeaterStaysOnInsideBand'");
  });

  it("asks for disabled tests too, so a disabled test can be run on purpose", () => {
    expect(command).toContain("--gtest_also_run_disabled_tests");
  });

  it("quotes a filter that has shell characters in it", () => {
    const risky = buildRunCommand({ remoteDir: "/data/qte/app", binary: "t", filter: "A.B'; rm -rf /; '" });
    expect(risky).toContain(`--gtest_filter='A.B'\\''; rm -rf /; '\\'''`);
  });
});

describe("buildInstallCommand", () => {
  it("moves the staged libraries and programs into place and stops at the first move that fails", () => {
    const command = buildInstallCommand("/data/qte/app/.incoming");
    expect(command).toContain("cd '/data/qte/app/.incoming'");
    expect(command.match(/mv -f "\$f" \S+ \|\| exit 1/g)).toEqual(['mv -f "$f" ../lib/ || exit 1', 'mv -f "$f" ../ || exit 1']);
    expect(command.endsWith("&& cd .. && rm -rf .incoming")).toBe(true);
  });
});

describe("readPid", () => {
  it("finds the process id as soon as its marker line arrives", () => {
    expect(readPid("[ RUN      ] A.B\n@@QTE:pid:1409045\n")).toBe(1409045);
  });

  it("gives nothing while the marker has not arrived", () => {
    expect(readPid("@@QTE:pi")).toBeUndefined();
  });
});

describe("parseRunOutput", () => {
  const output = [
    "@@QTE:pid:1409045",
    "[ RUN      ] A.B",
    "[       OK ] A.B (0 ms)",
    "@@QTE:exit:0",
    "@@QTE:result",
    '{"testsuites":[]}',
    "@@QTE:slog2",
    "Dec 12 13:14:56.827  thermostat.1409045  control*  4  SLOG2_WARNING  rejected",
    "@@QTE:end",
    ""
  ].join("\n");

  it("splits the stream into pid, exit code, test output, result file and log lines", () => {
    expect(parseRunOutput(output)).toEqual({
      pid: 1409045,
      exitCode: 0,
      testOutput: "[ RUN      ] A.B\n[       OK ] A.B (0 ms)",
      resultJson: '{"testsuites":[]}',
      slog2: "Dec 12 13:14:56.827  thermostat.1409045  control*  4  SLOG2_WARNING  rejected",
      complete: true
    });
  });

  it("keeps what arrived when the run was cut off before the end", () => {
    const cut = parseRunOutput("@@QTE:pid:77\n[ RUN      ] A.B\n");
    expect(cut).toEqual({ pid: 77, testOutput: "[ RUN      ] A.B", resultJson: "", slog2: "", complete: false });
  });
});

describe("createTestOutputFilter", () => {
  it("passes on only the lines the test printed, also when a chunk ends in the middle of a line", () => {
    const filter = createTestOutputFilter();
    const shown = [
      filter("@@QTE:pid:77\n[ RUN      ] A"),
      filter(".B\n[       OK ] A.B (0 ms)\n\n@@QTE:ex"),
      filter("it:0\n@@QTE:result\n{\"testsuites\":[]}\n@@QTE:slog2\nDec 12 raw line\n@@QTE:end\n")
    ].join("");
    expect(shown).toBe("[ RUN      ] A.B\n[       OK ] A.B (0 ms)\n\n");
  });
});
