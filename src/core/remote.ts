export interface RunRequest {
  remoteDir: string;
  binary: string;
  filter: string;
}

export interface RunOutput {
  pid?: number;
  exitCode?: number;
  testOutput: string;
  resultJson: string;
  slog2: string;
  complete: boolean;
}

const MARK = "@@QTE:";
const RESULT_FILE = "qte-result.json";

export function quote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

/**
 * One shell command for the target. It starts a single test in its own process, so the
 * slog2 buffer set of that process holds only the lines of this test, and prints the
 * pid, exit code, GoogleTest JSON report and those slog2 lines in marked sections.
 */
export function buildRunCommand(request: RunRequest): string {
  const dir = quote(request.remoteDir);
  const lib = quote(`${request.remoteDir}/lib`);
  return [
    `cd ${dir} && rm -f ${RESULT_FILE}`,
    `LD_LIBRARY_PATH=${lib}:$LD_LIBRARY_PATH ./${quote(request.binary)} --gtest_filter=${quote(request.filter)}` +
      ` --gtest_also_run_disabled_tests --gtest_color=no --gtest_output=json:${RESULT_FILE} 2>&1 &`,
    `pid=$!; echo "${MARK}pid:$pid"; wait $pid; rc=$?`,
    `echo; echo "${MARK}exit:$rc"`,
    `echo "${MARK}result"; cat ${RESULT_FILE} 2>/dev/null; echo`,
    `echo "${MARK}slog2"; for f in /dev/shmem/slogger2/*.$pid; do [ -e "$f" ] && slog2info -S -l "$f"; done`,
    `echo "${MARK}end"`
  ].join("\n");
}

export function readPid(partialOutput: string): number | undefined {
  const match = /^@@QTE:pid:(\d+)$/m.exec(partialOutput);
  return match === null ? undefined : Number(match[1]);
}

export function parseRunOutput(output: string): RunOutput {
  const sections: Record<"test" | "result" | "slog2", string[]> = { test: [], result: [], slog2: [] };
  const run: RunOutput = { testOutput: "", resultJson: "", slog2: "", complete: false };
  let current: keyof typeof sections = "test";
  for (const line of output.split("\n")) {
    if (!line.startsWith(MARK)) {
      sections[current].push(line);
      continue;
    }
    const [name, value] = line.slice(MARK.length).split(":");
    if (name === "pid") {
      run.pid = Number(value);
    } else if (name === "exit") {
      run.exitCode = Number(value);
    } else if (name === "result" || name === "slog2") {
      current = name;
    } else if (name === "end") {
      run.complete = true;
    }
  }
  run.testOutput = sections.test.join("\n").trim();
  run.resultJson = sections.result.join("\n").trim();
  run.slog2 = sections.slog2.join("\n").trim();
  return run;
}
