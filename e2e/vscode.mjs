// Starts a real VS Code with the extension loaded and the sample project open.
import { downloadAndUnzipVSCode } from "@vscode/test-electron";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const SETTINGS = {
  "workbench.startupEditor": "none",
  "workbench.colorTheme": "Default Dark Modern",
  "security.workspace.trust.enabled": false,
  "telemetry.telemetryLevel": "off",
  "update.mode": "none",
  "extensions.autoUpdate": false,
  "window.zoomLevel": 1,
  "window.titleBarStyle": "custom",
  "window.commandCenter": false,
  "workbench.layoutControl.enabled": false,
  "chat.commandCenter.enabled": false,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "editor.minimap.enabled": false,
  "testing.openTesting": "neverOpen",
  "testing.automaticallyOpenPeekView": "never"
};

export async function launch() {
  const executable = await downloadAndUnzipVSCode("stable");
  const userData = mkdtempSync(join(tmpdir(), "qte-vscode-"));
  mkdirSync(join(userData, "User"), { recursive: true });
  writeFileSync(join(userData, "User", "settings.json"), JSON.stringify(SETTINGS));

  const app = await electron.launch({
    executablePath: executable,
    args: [
      `--extensionDevelopmentPath=${repo}`,
      `--user-data-dir=${userData}`,
      `--extensions-dir=${join(userData, "extensions")}`,
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-updates",
      "--no-sandbox",
      "--disable-gpu",
      "--window-size=1920,1080",
      join(repo, "sample")
    ]
  });
  const page = await app.firstWindow();
  await page.waitForSelector(".monaco-workbench", { timeout: 60_000 });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setBounds({ x: 0, y: 0, width: 1920, height: 1080 }));
  return { app, page };
}

/** Runs a command by its title through the command palette, the way a user would. */
export async function command(page, title) {
  await page.keyboard.press("F1");
  await page.waitForSelector(".quick-input-widget:not([style*='display: none']) input");
  await page.keyboard.type(title, { delay: 15 });
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
}

/** Opens the Testing view from the activity bar and unfolds every suite. */
export async function openTestExplorer(page) {
  await page.locator('.activitybar .action-label[aria-label^="Testing"]').click();
  const tree = page.locator(".test-explorer-tree");
  await tree.locator(".monaco-list-row").first().waitFor({ timeout: 120_000 });
  for (;;) {
    const collapsed = tree.locator(".monaco-tl-twistie.collapsible.collapsed");
    if ((await collapsed.count()) === 0) {
      break;
    }
    await collapsed.first().click();
    await page.waitForTimeout(200);
  }
  return tree;
}
