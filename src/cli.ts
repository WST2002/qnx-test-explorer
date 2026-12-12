import { dirname, relative, resolve } from "node:path";
import { CONFIG_FILE, loadConfig } from "./core/config.js";
import { describeRun, summarise } from "./core/report.js";
import { RunOutcome, TargetRunner } from "./runner.js";

const USAGE = `Usage: qnx-test <list|run> [--config <path to ${CONFIG_FILE}>] [--filter <text>]

  list   build, deploy and print the tests found on the target
  run    build, deploy and run every test (or those whose name contains --filter)`;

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
      for (const test of suite.tests.filter((t) => t.id.includes(filter))) {
        if (command === "list") {
          console.log(test.id);
          continue;
        }
        if (test.name.startsWith("DISABLED_") && filter === "") {
          continue;
        }
        const run = await runner.runTest(binary, test.id);
        outcomes.push(run.outcome);
        const failures = run.failures.map((f) => (f.file === undefined ? f : { ...f, file: relative(process.cwd(), f.file) }));
        console.log(describeRun(test.id, { ...run, failures }));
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
