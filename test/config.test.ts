import { describe, expect, it } from "vitest";
import { loadConfig, parseConfig } from "../src/core/config.js";

const minimal = { target: { host: "127.0.0.1" }, binaries: ["build/thermostat_test"] };

describe("parseConfig", () => {
  it("fills the defaults a small config leaves out", () => {
    expect(parseConfig(JSON.stringify(minimal))).toEqual({
      target: { host: "127.0.0.1", port: 22, user: "root", hostKeyChecking: "accept-new" },
      binaries: ["build/thermostat_test"],
      libraries: [],
      remoteDir: "/data/qnx-tests",
      timeoutSeconds: 30
    });
  });

  it("keeps the values a full config gives", () => {
    const config = parseConfig(
      JSON.stringify({
        target: { host: "10.0.0.5", port: 2222, user: "qnxuser", hostKeyChecking: "off" },
        sdpEnv: "~/qnx800/qnxsdp-env.sh",
        build: "make",
        binaries: ["build/a_test", "build/b_test"],
        libraries: ["$QNX_TARGET/x86_64/usr/lib/libgtest.so.1.11.0"],
        remoteDir: "/data/qte/thermostat",
        timeoutSeconds: 5
      })
    );
    expect(config.target).toEqual({ host: "10.0.0.5", port: 2222, user: "qnxuser", hostKeyChecking: "off" });
    expect(config.sdpEnv).toBe("~/qnx800/qnxsdp-env.sh");
    expect(config.build).toBe("make");
    expect(config.binaries).toEqual(["build/a_test", "build/b_test"]);
    expect(config.timeoutSeconds).toBe(5);
  });

  it("names the missing field when there is no target host", () => {
    expect(() => parseConfig(JSON.stringify({ binaries: ["t"] }))).toThrow(
      'qnx-tests.json has no "target.host": add the address of the QNX target, for example "127.0.0.1"'
    );
  });

  it("names the missing field when there are no test binaries", () => {
    expect(() => parseConfig(JSON.stringify({ target: { host: "h" }, binaries: [] }))).toThrow(
      'qnx-tests.json has no "binaries": list the GoogleTest programs to run, for example ["build/my_test"]'
    );
  });

  it("refuses a remote folder that is not an absolute path", () => {
    expect(() => parseConfig(JSON.stringify({ ...minimal, remoteDir: "tests" }))).toThrow(
      'qnx-tests.json "remoteDir" is not an absolute path: use a writable folder on the target, for example "/data/qnx-tests"'
    );
  });

  it("says so when the file is not JSON", () => {
    expect(() => parseConfig("{ target: ")).toThrow(/qnx-tests.json is not valid JSON/);
  });
});

describe("loadConfig", () => {
  it("says where it looked and what to do when the file is missing", () => {
    expect(() => loadConfig("/no/such/folder/qnx-tests.json")).toThrow(
      "No config at /no/such/folder/qnx-tests.json: create a qnx-tests.json there or pass its path with --config"
    );
  });

  it("names the setting when a value has the wrong type", () => {
    const withValue = (extra: object): string => JSON.stringify({ ...minimal, ...extra });
    expect(() => parseConfig(withValue({ remoteDir: 5 }))).toThrow(/"remoteDir" is not an absolute path/);
    expect(() => parseConfig(withValue({ timeoutSeconds: "5" }))).toThrow(/"timeoutSeconds" must be a number of seconds above 0/);
    expect(() => parseConfig(withValue({ target: { host: "127.0.0.1", port: "2222" } }))).toThrow(/"target.port" must be a port number/);
  });

  it("refuses settings that would be misread later", () => {
    const withValue = (extra: object): string => JSON.stringify({ ...minimal, ...extra });
    expect(() => parseConfig("null")).toThrow(/qnx-tests.json must be a JSON object/);
    expect(() => parseConfig(withValue({ target: { host: "127.0.0.1", hostKeyChecking: "no" } }))).toThrow(/"target.hostKeyChecking" must be "accept-new" or "off"/);
    expect(() => parseConfig(withValue({ target: { host: "127.0.0.1", user: 5 } }))).toThrow(/"target.user" must be a user name/);
    expect(() => parseConfig(withValue({ libraries: "lib/libgtest.so" }))).toThrow(/"libraries" must be a list of paths/);
    expect(() => parseConfig(withValue({ binaries: [5] }))).toThrow(/"binaries"/);
  });
});
