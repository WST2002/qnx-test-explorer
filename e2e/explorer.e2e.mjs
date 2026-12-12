// End-to-end check in a real VS Code against a real QNX 8.0 target (scripts/run-target.sh).
// Run with: xvfb-run -a -s "-screen 0 1920x1080x24" node e2e/explorer.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { command, launch, openTestExplorer } from "./vscode.mjs";

const shots = "e2e/screenshots";
mkdirSync(shots, { recursive: true });

const { app, page } = await launch();
try {
  const explorer = await openTestExplorer(page);
  await explorer.getByText("ThermostatServerTest").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: `${shots}/01-tests-found.png` });

  for (const name of ["HeaterTurnsOnBelowLowLimit", "HeaterStaysOnInsideBand", "RejectsAnUnknownMessageType", "DISABLED_WaitsForAServerThatNeverReplies"]) {
    await explorer.getByText(name).waitFor({ timeout: 30_000 });
  }

  await command(page, "Test: Run All Tests");
  const summary = page.locator(".result-summary-container");
  await summary.getByText("4/5").waitFor({ timeout: 120_000 });
  await page.screenshot({ path: `${shots}/02-run-all.png` });
  assert.match(await summary.innerText(), /4\/5/, "four of the five enabled tests pass, the disabled hang test is left out");

  await command(page, "Test: Show Output");
  const results = page.locator(".part.panel .xterm-rows").first();
  await results.waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  const shown = await page.locator(".part.panel").innerText();
  assert.match(shown, /slog2 lines of/, "the Test Results panel shows the slog2 lines of a test");
  assert.doesNotMatch(shown, /@@QTE|"testsuites"/, "markers and the raw JSON report stay out of the output");
  await page.screenshot({ path: `${shots}/03-output-with-slog2.png` });

  const failed = explorer.locator(".monaco-list-row", { hasText: "HeaterStaysOnInsideBand" });
  await failed.click();
  await page.getByText("slog2 lines of this test").first().waitFor({ timeout: 30_000 });
  const failure = (await page.locator(".peekview-widget").first().innerText()).replaceAll("\u00a0", " ");
  assert.match(failure, /Which is: 0/, "the failure message of GoogleTest is shown at the test");
  assert.match(failure, /reading 20000 above limit 19000: heater off/, "the slog2 lines of the failed test are shown with it");
  assert.doesNotMatch(failure, /reading 21500/, "lines of other tests are not mixed in");
  await page.screenshot({ path: `${shots}/03b-failure-with-slog2.png` });
  await page.keyboard.press("Escape");

  const hung = explorer.locator(".monaco-list-row", { hasText: "DISABLED_WaitsForAServerThatNeverReplies" });
  await hung.hover();
  await hung.locator('.action-label[aria-label^="Run Test"]').click();
  await hung.locator(".codicon-testing-error-icon").waitFor({ timeout: 60_000 });
  await hung.click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/04-hung-test-threads.png` });
  await page.getByText("its message to pid").first().waitFor({ timeout: 30_000 });
  const peek = (await page.locator(".peekview-widget").first().innerText()).replaceAll("\u00a0", " ");
  assert.match(peek, /thread 1: SEND-blocked, its message to pid \d+ was not received yet \(last kernel call msg_sendv\)/);

  console.log("e2e passed: tests found, run from the Test Explorer, slog2 lines shown, hung test explained");
} catch (error) {
  await page.screenshot({ path: `${shots}/failure.png` });
  throw error;
} finally {
  await app.close();
}
