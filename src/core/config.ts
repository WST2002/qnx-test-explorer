import { readFileSync } from "node:fs";

export interface TargetConfig {
  host: string;
  port: number;
  user: string;
  hostKeyChecking: "accept-new" | "off";
}

export interface Config {
  target: TargetConfig;
  /** Script that sets up the QNX SDP environment, sourced before the build and the deploy. */
  sdpEnv?: string;
  /** Shell command that cross-builds the test binaries, run in the folder of the config file. */
  build?: string;
  /** GoogleTest programs, relative to the folder of the config file. */
  binaries: string[];
  /** Shared libraries to copy next to the tests; shell variables such as $QNX_TARGET are expanded. */
  libraries: string[];
  remoteDir: string;
  timeoutSeconds: number;
}

type RawConfig = Partial<Omit<Config, "target">> & { target?: Partial<TargetConfig> };

export const CONFIG_FILE = "qnx-tests.json";

export function parseConfig(text: string): Config {
  const raw = readJson(text);
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${CONFIG_FILE} must be a JSON object with "target" and "binaries", for example {"target": {"host": "127.0.0.1"}, "binaries": ["build/my_test"]}`);
  }
  const host = raw.target?.host;
  if (typeof host !== "string" || host === "") {
    throw new Error(`${CONFIG_FILE} has no "target.host": add the address of the QNX target, for example "127.0.0.1"`);
  }
  if (!Array.isArray(raw.binaries) || raw.binaries.length === 0 || !raw.binaries.every((b) => typeof b === "string")) {
    throw new Error(`${CONFIG_FILE} has no "binaries": list the GoogleTest programs to run, for example ["build/my_test"]`);
  }
  const remoteDir = raw.remoteDir ?? "/data/qnx-tests";
  if (typeof remoteDir !== "string" || !remoteDir.startsWith("/")) {
    throw new Error(
      `${CONFIG_FILE} "remoteDir" is not an absolute path: use a writable folder on the target, for example "/data/qnx-tests"`
    );
  }
  const port = raw.target?.port ?? 22;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${CONFIG_FILE} "target.port" must be a port number: use the SSH port of the target, for example 22`);
  }
  const user = raw.target?.user ?? "root";
  if (typeof user !== "string" || user === "") {
    throw new Error(`${CONFIG_FILE} "target.user" must be a user name on the target, for example "root"`);
  }
  const hostKeyChecking = raw.target?.hostKeyChecking ?? "accept-new";
  if (hostKeyChecking !== "accept-new" && hostKeyChecking !== "off") {
    throw new Error(`${CONFIG_FILE} "target.hostKeyChecking" must be "accept-new" or "off"`);
  }
  const libraries = raw.libraries ?? [];
  if (!Array.isArray(libraries) || !libraries.every((l) => typeof l === "string")) {
    throw new Error(`${CONFIG_FILE} "libraries" must be a list of paths, for example ["$QNX_TARGET/x86_64/usr/lib/libgtest.so.1.11.0"]`);
  }
  const timeoutSeconds = raw.timeoutSeconds ?? 30;
  if (typeof timeoutSeconds !== "number" || !(timeoutSeconds > 0)) {
    throw new Error(`${CONFIG_FILE} "timeoutSeconds" must be a number of seconds above 0, for example 30`);
  }
  return {
    target: {
      host,
      port,
      user,
      hostKeyChecking
    },
    ...(raw.sdpEnv === undefined ? {} : { sdpEnv: raw.sdpEnv }),
    ...(raw.build === undefined ? {} : { build: raw.build }),
    binaries: raw.binaries,
    libraries,
    remoteDir,
    timeoutSeconds
  };
}

export function loadConfig(path: string): Config {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`No config at ${path}: create a ${CONFIG_FILE} there or pass its path with --config`);
  }
  return parseConfig(text);
}

function readJson(text: string): RawConfig {
  try {
    return JSON.parse(text) as RawConfig;
  } catch (error) {
    throw new Error(`${CONFIG_FILE} is not valid JSON: ${(error as Error).message}`);
  }
}
