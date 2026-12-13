import { dirname, relative, resolve } from "node:path";
import { CONFIG_FILE, loadConfig } from "./core/config.js";
import { selectForRun } from "./core/gtestList.js";
import { describeRun, summarise } from "./core/report.js";
import { RunOutcome, TargetRunner } from "./runner.js";

const USAGE = `Usage: qnx-test <list|run> [--config <path to ${CONFIG_FILE}>] [--filter <text>]

  list   build, deploy and print the tests found on the target
  run    build, deploy and run every enabled test, or those whose name contains --filter
         (a disabled test runs only when the filter names it, for example --filter DISABLED_Waits)`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function main(args: string[]): Promise<number> {
  const command = args[0];
  if (command !== "list" && command !== "run") {
    console.error(USAGE);
    return 2;
  }
  const configPath = resolve(option(args, "--config") ?? CONFIG_FILE);
  const config = loadConfig(configPath);
  const runner = new TargetRunner(config, dirname(configPath));
  const filter = option(args, "--filter") ?? "";

  await runner.build((chunk) => process.stdout.write(chunk));
  await runner.deploy();

  const outcomes: RunOutcome[] = [];
  for (const binary of config.binaries) {
    for (const suite of await runner.list(binary)) {
      const ids = suite.tests.map((t) => t.id);
      if (command === "list") {
        ids.filter((id) => id.includes(filter)).forEach((id) => console.log(id));
        continue;
      }
      for (const id of selectForRun(ids, filter)) {
        const run = await runner.runTest(binary, id);
        outcomes.push(run.outcome);
        const failures = run.failures.map((f) => (f.file === undefined ? f : { ...f, file: relative(process.cwd(), f.file) }));
        console.log(describeRun(id, { ...run, failures }));
      }
    }
  }
  if (command === "list") {
    return 0;
  }
  const summary = summarise(outcomes);
  console.log(`\n${summary.text}`);
  return summary.ok ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: Error) => {
    console.error(error.message);
    process.exit(2);
  }
);
