import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/core/config.js";
import { buildInstallCommand } from "../src/core/remote.js";
import { TargetRunner } from "../src/runner.js";

// These start bash and the ssh client of the host, so they run on Linux and in WSL.
describe.skipIf(process.platform === "win32")("TargetRunner on the host", () => {
  const config = (extra: object): ReturnType<typeof parseConfig> =>
    parseConfig(JSON.stringify({ target: { host: "127.0.0.1", port: 1, hostKeyChecking: "off" }, binaries: ["build/a_test"], ...extra }));

  it("puts the last lines of a failed build into the error", async () => {
    const runner = new TargetRunner(config({ build: "echo 'thermostat.c:35: error: expected ;'; exit 3" }), tmpdir());
    await expect(runner.build(() => {})).rejects.toThrow(/Build failed with exit code 3[\s\S]*thermostat\.c:35: error: expected ;/);
  });

  it("says the target is not reachable instead of reporting a hung test", async () => {
    const runner = new TargetRunner(config({ timeoutSeconds: 30 }), tmpdir());
    await expect(runner.runTest("build/a_test", "Suite.Test")).rejects.toThrow(/Could not run Suite\.Test on root@127\.0\.0\.1 port 1: check that the target is running/);
  }, 30_000);

  it("fails the install when a staged file cannot be moved into place", () => {
    const root = mkdtempSync(join(tmpdir(), "qte-install-"));
    mkdirSync(join(root, ".incoming/lib"), { recursive: true });
    writeFileSync(join(root, ".incoming/lib/libgtest.so"), "");
    writeFileSync(join(root, ".incoming/a_test"), "");
    expect(() => execFileSync("sh", ["-c", buildInstallCommand(join(root, ".incoming"))], { stdio: "pipe" })).toThrow();
  });
});
