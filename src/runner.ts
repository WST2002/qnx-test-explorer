import { spawn } from "node:child_process";
import { basename, resolve } from "node:path";
import { Config } from "./core/config.js";
import { ListedSuite, parseGtestList } from "./core/gtestList.js";
import { Failure, parseGtestResult } from "./core/gtestResult.js";
import { PIDIN_FORMAT, ThreadState, parseThreads } from "./core/pidin.js";
import { buildInstallCommand, buildRunCommand, createTestOutputFilter, parseRunOutput, quote, readPid } from "./core/remote.js";
import { Slog2Line, parseSlog2 } from "./core/slog2.js";

export type RunOutcome = "passed" | "failed" | "skipped" | "timedOut" | "crashed";

export interface TestRun {
  outcome: RunOutcome;
  durationMs: number;
  failures: Failure[];
  /** slog2 lines the test process wrote on the target. */
  logs: Slog2Line[];
  /** Thread states taken on the target just before a hung test was killed. */
  threads: ThreadState[];
}

interface ShellResult {
  code: number;
  output: string;
}

type OutputListener = (chunk: string) => void;

const BUILD_ERROR_LINES = 20;

export class TargetRunner {
  constructor(
    private readonly config: Config,
    private readonly projectDir: string
  ) {}

  /** Cross-builds the test binaries on the host with the QNX toolchain. */
  async build(onOutput: OutputListener): Promise<void> {
    if (this.config.build === undefined) {
      return;
    }
    const result = await this.hostShell(this.config.build, onOutput);
    if (result.code !== 0) {
      const lastLines = result.output.trim().split("\n").slice(-BUILD_ERROR_LINES).join("\n");
      throw new Error(`Build failed with exit code ${result.code}: fix the errors of "${this.config.build}"\n${lastLines}`);
    }
  }

  /**
   * Copies the test binaries and their shared libraries to the target. Files land in a
   * staging folder first and are then renamed into place, because QNX refuses to
   * overwrite a program that is still loaded ("Resource busy").
   */
  async deploy(): Promise<void> {
    const { remoteDir, binaries, libraries } = this.config;
    const staging = `${remoteDir}/.incoming`;
    await this.targetShell(`rm -rf ${quote(staging)} && mkdir -p ${quote(`${staging}/lib`)} ${quote(`${remoteDir}/lib`)}`, "create the remote folder");
    await this.copy(binaries.map(quote).join(" "), staging);
    if (libraries.length > 0) {
      await this.copy(libraries.map((library) => `"${library}"`).join(" "), `${staging}/lib`);
    }
    await this.targetShell(buildInstallCommand(staging), "move the new files into place");
  }

  /** Asks a deployed test binary on the target for its suites and tests. */
  async list(binary: string): Promise<ListedSuite[]> {
    const { remoteDir } = this.config;
    const listing = `${remoteDir}/qte-list.json`;
    const output = await this.targetShell(
      `cd ${quote(remoteDir)} && LD_LIBRARY_PATH=${quote(`${remoteDir}/lib`)}:$LD_LIBRARY_PATH ./${quote(basename(binary))}` +
        ` --gtest_list_tests --gtest_output=json:${quote(listing)} >/dev/null && cat ${quote(listing)}`,
      `list the tests of ${binary}`
    );
    return parseGtestList(output).map((suite) => ({
      name: suite.name,
      tests: suite.tests.map((test) => ({ ...test, ...(test.file === undefined ? {} : { file: this.hostPath(test.file) }) }))
    }));
  }

  /** Runs one test in its own process on the target; onOutput gets what the test prints, as it prints it. */
  async runTest(binary: string, testId: string, onOutput: OutputListener = () => {}): Promise<TestRun> {
    const command = buildRunCommand({ remoteDir: this.config.remoteDir, binary: basename(binary), filter: testId });
    const started = Date.now();
    let snapshot: Promise<ThreadState[]> | undefined;
    let seen = "";

    // The timeout counts from the moment the test process exists on the target, so a slow
    // SSH connection cannot use it up before the test has started.
    let timer: NodeJS.Timeout | undefined;
    const testOutput = createTestOutputFilter();
    const result = await this.ssh(command, (chunk) => {
      seen += chunk;
      const pid = timer === undefined ? readPid(seen) : undefined;
      if (pid !== undefined) {
        timer = setTimeout(() => {
          snapshot = this.snapshotAndKill(pid).catch(() => []);
        }, this.config.timeoutSeconds * 1000);
      }
      const shown = testOutput(chunk);
      if (shown !== "") {
        onOutput(shown);
      }
    });
    clearTimeout(timer);
    if (timer === undefined) {
      throw new Error(
        `Could not run ${testId} on ${this.destination()} port ${this.config.target.port}: ` +
          `check that the target is running and reachable over SSH. Output: ${result.output.trim()}`
      );
    }

    const run = parseRunOutput(result.output);
    const base = {
      durationMs: Date.now() - started,
      logs: parseSlog2(run.slog2),
      threads: snapshot === undefined ? [] : await snapshot
    };
    if (snapshot !== undefined) {
      return { ...base, outcome: "timedOut", failures: [{ message: `No result after ${this.config.timeoutSeconds} s: the test process was killed` }] };
    }
    const reported = run.resultJson === "" ? undefined : parseGtestResult(run.resultJson).get(testId);
    if (reported === undefined) {
      return {
        ...base,
        outcome: "crashed",
        failures: [{ message: `The test process ended with exit code ${run.exitCode ?? "unknown"} before it wrote a result` }]
      };
    }
    return {
      ...base,
      outcome: reported.outcome,
      durationMs: reported.durationMs,
      failures: reported.failures.map((failure) => ({
        ...failure,
        ...(failure.file === undefined ? {} : { file: this.hostPath(failure.file) })
      }))
    };
  }

  private async snapshotAndKill(pid: number): Promise<ThreadState[]> {
    const result = await this.ssh(`pidin -p ${pid} -F ${quote(PIDIN_FORMAT)}; kill -9 ${pid}`);
    return parseThreads(result.output);
  }

  private hostPath(file: string): string {
    return resolve(this.projectDir, file);
  }

  private sshOptions(portFlag: "-p" | "-P"): string {
    const { port, hostKeyChecking } = this.config.target;
    const hostKey =
      hostKeyChecking === "off"
        ? "-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null"
        : "-o StrictHostKeyChecking=accept-new";
    return (
      `${portFlag} ${port} ${hostKey} -o BatchMode=yes -o ConnectTimeout=10 -o LogLevel=ERROR` +
      ` -o ControlMaster=auto -o ControlPersist=60 -o ControlPath=~/.ssh/qte-%C`
    );
  }

  private destination(): string {
    return `${this.config.target.user}@${this.config.target.host}`;
  }

  private ssh(command: string, onOutput: OutputListener = () => {}): Promise<ShellResult> {
    return this.hostShell(`ssh ${this.sshOptions("-p")} ${this.destination()} ${quote(command)}`, onOutput, false);
  }

  private async targetShell(command: string, purpose: string): Promise<string> {
    const result = await this.ssh(command);
    if (result.code !== 0) {
      throw new Error(
        `Could not ${purpose} on ${this.destination()} port ${this.config.target.port}: ` +
          `check that the target is running and reachable over SSH. Output: ${result.output.trim()}`
      );
    }
    return result.output;
  }

  private async copy(sources: string, remoteFolder: string): Promise<void> {
    const result = await this.hostShell(`scp ${this.sshOptions("-P")} ${sources} ${this.destination()}:${quote(remoteFolder)}/`);
    if (result.code !== 0) {
      throw new Error(`Could not copy ${sources} to ${remoteFolder} on the target: ${result.output.trim()}`);
    }
  }

  private hostShell(command: string, onOutput: OutputListener = () => {}, withSdp = true): Promise<ShellResult> {
    const prefix = withSdp && this.config.sdpEnv !== undefined ? `source ${this.config.sdpEnv} >/dev/null && ` : "";
    return new Promise((resolvePromise, reject) => {
      const child = spawn("bash", ["-c", prefix + command], { cwd: this.projectDir });
      let output = "";
      const collect = (data: Buffer): void => {
        const chunk = data.toString();
        output += chunk;
        onOutput(chunk);
      };
      child.stdout.on("data", collect);
      child.stderr.on("data", collect);
      child.on("error", (error) => reject(new Error(`Could not start bash: ${error.message}. Open the project in Linux or WSL`)));
      child.on("close", (code) => resolvePromise({ code: code ?? 1, output }));
    });
  }
}
