import { basename, dirname } from "node:path";
import * as vscode from "vscode";
import { CONFIG_FILE, loadConfig } from "./core/config.js";
import { describeThread } from "./core/pidin.js";
import { formatLog } from "./core/report.js";
import { TargetRunner, TestRun } from "./runner.js";

interface TestTarget {
  runner: TargetRunner;
  binary: string;
  testId: string;
}

const targets = new WeakMap<vscode.TestItem, TestTarget>();

export function activate(context: vscode.ExtensionContext): void {
  const controller = vscode.tests.createTestController("qnxTests", "QNX Tests");
  const refresh = (): Promise<void> => discover(controller);
  controller.resolveHandler = async (item) => {
    if (item === undefined) {
      await refresh();
    }
  };
  controller.refreshHandler = refresh;
  controller.createRunProfile("Run on QNX target", vscode.TestRunProfileKind.Run, (request, token) => runTests(controller, request, token), true);

  const watcher = vscode.workspace.createFileSystemWatcher(`**/${CONFIG_FILE}`);
  watcher.onDidChange(refresh);
  watcher.onDidCreate(refresh);
  watcher.onDidDelete(refresh);

  context.subscriptions.push(controller, watcher, vscode.commands.registerCommand("qnxTests.refresh", refresh));
}

/**
 * Builds each project, copies it to its target and fills the tree with the tests found
 * there. A single project shows its suites at the top level; several projects get one
 * node each.
 */
async function discover(controller: vscode.TestController): Promise<void> {
  const configs = await vscode.workspace.findFiles(`**/${CONFIG_FILE}`, "**/node_modules/**");
  const top: vscode.TestItem[] = [];
  for (const configUri of configs) {
    const projectNode = (): vscode.TestItem =>
      controller.createTestItem(configUri.toString(), basename(dirname(configUri.fsPath)), configUri);
    try {
      const items = await projectItems(controller, configUri);
      if (configs.length === 1) {
        top.push(...items);
      } else {
        const node = projectNode();
        node.children.replace(items);
        top.push(node);
      }
    } catch (error) {
      const node = projectNode();
      node.error = (error as Error).message;
      top.push(node);
    }
  }
  controller.items.replace(top);
}

/** The suites of a project, grouped by test binary when it has more than one. */
async function projectItems(controller: vscode.TestController, configUri: vscode.Uri): Promise<vscode.TestItem[]> {
  const config = loadConfig(configUri.fsPath);
  const runner = new TargetRunner(config, dirname(configUri.fsPath));
  await runner.build(() => {});
  await runner.deploy();
  const items: vscode.TestItem[] = [];
  for (const binary of config.binaries) {
    const prefix = `${configUri.toString()}|${binary}`;
    const suites: vscode.TestItem[] = [];
    for (const suite of await runner.list(binary)) {
      const suiteItem = controller.createTestItem(`${prefix}|${suite.name}`, suite.name);
      suiteItem.sortText = sourceOrder(suites.length);
      suites.push(suiteItem);
      for (const test of suite.tests) {
        const uri = test.file === undefined ? undefined : vscode.Uri.file(test.file);
        const item = controller.createTestItem(`${prefix}|${test.id}`, test.name, uri);
        item.sortText = sourceOrder(suiteItem.children.size);
        if (test.line !== undefined) {
          item.range = new vscode.Range(test.line - 1, 0, test.line - 1, 0);
        }
        targets.set(item, { runner, binary, testId: test.id });
        suiteItem.children.add(item);
      }
    }
    if (config.binaries.length === 1) {
      items.push(...suites);
    } else {
      const binaryItem = controller.createTestItem(prefix, binary);
      binaryItem.children.replace(suites);
      items.push(binaryItem);
    }
  }
  return items;
}

/** Sort key that keeps suites and tests in the order GoogleTest lists them. */
function sourceOrder(index: number): string {
  return String(index).padStart(6, "0");
}

function leaves(item: vscode.TestItem, into: vscode.TestItem[]): void {
  if (targets.has(item)) {
    into.push(item);
  }
  item.children.forEach((child) => leaves(child, into));
}

async function runTests(controller: vscode.TestController, request: vscode.TestRunRequest, token: vscode.CancellationToken): Promise<void> {
  const run = controller.createTestRun(request);
  const output = (text: string, item?: vscode.TestItem): void => run.appendOutput(text.replaceAll(/\r?\n/g, "\r\n"), undefined, item);
  try {
    if (request.include === undefined) {
      await discover(controller);
    }
    const queue: vscode.TestItem[] = [];
    if (request.include === undefined) {
      controller.items.forEach((item) => leaves(item, queue));
    } else {
      request.include.forEach((item) => leaves(item, queue));
    }
    // As in GoogleTest, a disabled test runs only when it is run on its own, not with its suite or project.
    const wanted = queue.filter(
      (item) => request.exclude?.includes(item) !== true && (request.include?.includes(item) === true || !item.label.startsWith("DISABLED_"))
    );

    const rebuilt = new Set<TargetRunner>();
    for (const item of wanted) {
      if (token.isCancellationRequested) {
        run.skipped(item);
        continue;
      }
      const target = targets.get(item);
      if (target === undefined) {
        continue;
      }
      if (request.include !== undefined && !rebuilt.has(target.runner)) {
        rebuilt.add(target.runner);
        await target.runner.build((chunk) => output(chunk));
        await target.runner.deploy();
      }
      run.started(item);
      try {
        const result = await target.runner.runTest(target.binary, target.testId, (chunk) => output(chunk, item));
        report(run, item, result, output);
      } catch (error) {
        run.errored(item, new vscode.TestMessage((error as Error).message));
      }
    }
  } catch (error) {
    output(`${(error as Error).message}\n`);
    void vscode.window.showErrorMessage(`QNX Tests: ${(error as Error).message}`);
  } finally {
    run.end();
  }
}

function report(run: vscode.TestRun, item: vscode.TestItem, result: TestRun, output: (text: string, item?: vscode.TestItem) => void): void {
  const logs = result.logs.map(formatLog);
  if (logs.length > 0) {
    output(`slog2 lines of ${item.label}:\n${logs.map((line) => `  ${line}`).join("\n")}\n`, item);
  }
  const logBlock = logs.length === 0 ? "" : `\n\nslog2 lines of this test:\n${logs.join("\n")}`;

  switch (result.outcome) {
    case "passed":
      run.passed(item, result.durationMs);
      return;
    case "skipped":
      run.skipped(item);
      return;
    case "failed": {
      const messages = result.failures.map((failure) => {
        const message = new vscode.TestMessage(failure.message + logBlock);
        if (failure.file !== undefined && failure.line !== undefined) {
          message.location = new vscode.Location(vscode.Uri.file(failure.file), new vscode.Position(failure.line - 1, 0));
        }
        return message;
      });
      run.failed(item, messages, result.durationMs);
      return;
    }
    case "timedOut":
    case "crashed": {
      const threads =
        result.threads.length === 0 ? "" : `\n\nThreads when it was killed:\n${result.threads.map(describeThread).join("\n")}`;
      const message = new vscode.TestMessage(result.failures.map((failure) => failure.message).join("\n") + threads + logBlock);
      if (item.uri !== undefined && item.range !== undefined) {
        message.location = new vscode.Location(item.uri, item.range);
      }
      run.errored(item, message, result.durationMs);
    }
  }
}
