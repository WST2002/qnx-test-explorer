# QNX Test Explorer

Run the GoogleTest suites of a QNX 8.0 project **on the target**, from the VS Code Test Explorer. Each test shows the slog2 lines it wrote, and a hung test shows the state of each of its threads and what it is blocked on.

![A failed test in VS Code, at its line, with the GoogleTest message and the two slog2 lines this test wrote on the QNX target](media/failure-with-slog2.png)

## The problem

QNX SDP 8.0 offers GoogleTest as an SDP package, but a test for code that uses message passing, pulses or slog2 only means something when it runs on QNX, because none of these exist on the host. So today a developer who works in VS Code does this for every change:

1. cross-build the test program,
2. copy it and its libraries to the target,
3. open a shell on the target and run it,
4. read the console output and search for the failing line in the editor by hand,
5. run `slog2info` and pick the lines of that one test out of everything else,
6. when a test hangs, press Ctrl+C and guess where it was stuck.

The red and green marks in the editor are missing. A test that blocks forever on `MsgSend()` gives no result at all, and the reason is lost when the process is killed.

## What this does

Open a project that has a `qnx-tests.json` file, open the Testing view, and:

- **The tests appear in the tree**, read from the test program on the target, in source order, each linked to its line.
- **Run one test, a suite or everything.** The extension cross-builds with your build command, copies the program and its libraries to the target over SSH, and runs each test in its own process on QNX.
- **A failure is shown at its line**, with the GoogleTest message.
- **Each test carries its own slog2 lines.** Because every test runs in its own process, its slog2 buffer set holds only what that test logged. The lines are read on the target with `slog2info` and shown with the result, with severity, buffer set and buffer name.
- **A hung test is explained before it is killed.** After the timeout the extension asks the QNX process manager for the state of every thread of the test process: `SEND`, `REPLY`, `RECEIVE`, `MUTEX`, what it is blocked on and the last kernel call. That goes into the test's error message.

![A hung test in VS Code: the message says thread 1 is SEND-blocked and which process it was sending to](media/hung-test.png)

![Run All from the Test Explorer: four tests pass, one fails, on a QNX 8.0 target](media/run-all.png)

The same engine is available as a command-line tool for CI:

```
$ cd sample
$ node ../dist/cli.js run
...
PASS  ThermostatTest.HeaterTurnsOnBelowLowLimit (0 ms)
  slog2 lines of this test:
    13:20:10.894 thermostat/control INFO     reading 18500 below low limit 19000: heater on
...
FAIL  ThermostatTest.HeaterStaysOnInsideBand (0 ms)
  test/thermostat_test.cpp:32
    Expected equality of these values:
      1
      thermostat_update(&thermostat, 20000)
        Which is: 0
  slog2 lines of this test:
    13:20:11.122 thermostat/control INFO     reading 18500 below low limit 19000: heater on
    13:20:11.122 thermostat/control INFO     reading 20000 above limit 19000: heater off
...

5 tests: 4 passed, 1 failed, 0 hung, 0 crashed, 0 skipped
```

The exit code is 1 when a test failed, hung or crashed. `list` prints the tests found on the target, and `run --filter <text>` runs only the enabled tests whose name contains the text; a disabled test runs only when the filter names it, for example `--filter DISABLED_Waits`.

## Requirements

| | |
|---|---|
| QNX version | QNX SDP 8.0 (QNX OS 8.0.0) with the package `com.qnx.qnx800.osr.googletest` |
| Target | QNX 8.0 x86_64 image from `mkqnximage`, running in QEMU, reached over SSH |
| Toolchain | `qcc` / `q++` 12.2.0 from the SDP, `-Vgcc_ntox86_64` and `-Vgcc_ntox86_64_cxx` |
| Host | Ubuntu 22.04, or Windows 11 with WSL2 (Ubuntu 22.04), with `git`, `ssh`, `scp`, `make`, `qemu-system-x86_64`, Node.js 20+ (`sudo apt install git openssh-client make qemu-system-x86`; Node.js 20 from nodejs.org or nvm, as Ubuntu 22.04's own package is older) |
| Editor | VS Code 1.90 or newer (in a WSL window on Windows) |

## Try it with the sample

The `sample/` folder is a small thermostat controller for QNX: control logic that logs to slog2 and a server that takes readings over native message passing. It has five tests, one of which fails because of a bug planted in the hysteresis, and a sixth, disabled test that hangs on purpose.

A step-by-step codelab walks through the same path, first by hand and then in VS Code: [Unit-test QNX 8.0 code with GoogleTest on a QEMU target, from VS Code](https://github.com/WST2002/codelabs/blob/add-googletest-codelab/markdown/googletest-on-qnx-with-vscode/googletest-on-qnx-with-vscode.md) (submitted to the QNX codelabs as [qnx/codelabs#159](https://github.com/qnx/codelabs/pull/159)).

**1. Add GoogleTest to the SDP**

The steps assume the SDP is installed in `~/qnx800` (if it is elsewhere, change `sdpEnv` in `sample/qnx-tests.json`). Install the package `com.qnx.qnx800.osr.googletest` with the QNX Software Center, then check it:

```
source ~/qnx800/qnxsdp-env.sh
ls $QNX_TARGET/x86_64/usr/lib/libgtest.so.1.11.0
```

**2. Get the code and build the tool**

```
git clone https://github.com/WST2002/qnx-test-explorer.git ~/qnx-test-explorer
cd ~/qnx-test-explorer
npm install
npm run build
```

**3. Build a QNX 8.0 image and start it in QEMU**

The image takes your public SSH key, so the tool can log in without a password. If you have no key yet, make one first, without a passphrase, because the tool logs in non-interactively: `mkdir -p ~/.ssh && ssh-keygen -q -t ed25519 -N '' -f ~/.ssh/id_ed25519`.

```
source ~/qnx800/qnxsdp-env.sh
mkdir -p ~/qnx-target
cd ~/qnx-target
mkqnximage --type=qemu --arch=x86_64 --ssh-ident=$HOME/.ssh/id_ed25519.pub
cd ~/qnx-test-explorer
scripts/run-target.sh ~/qnx-target
```

`run-target.sh` starts QEMU with user-mode networking and forwards the target's SSH port to `127.0.0.1:2222`. It needs no bridge and no `sudo`. The target takes a few seconds to boot; wait until this answers with a line that starts with `QNX noname 8.0.0` (`noname` is the default host name of a `mkqnximage` image; the image in the demo video was built with `--hostname=qnxtarget`, so it answers `QNX qnxtarget 8.0.0`):

```
ssh -p 2222 -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null root@127.0.0.1 uname -a
```

**4. Run the tests from the command line**

```
cd sample
node ../dist/cli.js run
```

Four tests pass and `ThermostatTest.HeaterStaysOnInsideBand` fails, with the slog2 lines of each test.

**5. Run them in VS Code**

Open the `qnx-test-explorer` folder in VS Code and press F5. A second window opens with the `sample` folder. Open the Testing view there and run everything, then run `DISABLED_WaitsForAServerThatNeverReplies` on its own to see a hung test explained.

To install the extension instead, download `qnx-test-explorer-0.1.0.vsix` from the [Releases page](https://github.com/WST2002/qnx-test-explorer/releases) (or package it yourself with `npx @vscode/vsce package`) and choose "Install from VSIX" in the Extensions view.

## Use it in your own project

Put a `qnx-tests.json` next to your build files:

```json
{
  "target": { "host": "127.0.0.1", "port": 2222, "user": "root", "hostKeyChecking": "off" },
  "sdpEnv": "~/qnx800/qnxsdp-env.sh",
  "build": "make",
  "binaries": ["build/thermostat_test"],
  "libraries": ["$QNX_TARGET/x86_64/usr/lib/libgtest.so.1.11.0"],
  "remoteDir": "/data/qte/thermostat",
  "timeoutSeconds": 5
}
```

| Field | Meaning | Default |
|---|---|---|
| `target.host` | Address of the QNX target | required |
| `target.port`, `target.user` | SSH port and user (key login) | `22`, `root` |
| `target.hostKeyChecking` | `accept-new`, or `off` for a QEMU image whose host key changes on every rebuild | `accept-new` |
| `sdpEnv` | Script sourced before the build and the copy, so `qcc` and `$QNX_TARGET` are set | none |
| `build` | Command that cross-builds the tests, run in the folder of the file | none |
| `binaries` | GoogleTest programs to run | required |
| `libraries` | Shared libraries to copy next to the tests. The default `mkqnximage` image has no `libgtest.so` | none |
| `remoteDir` | Writable folder on the target | `/data/qnx-tests` |
| `timeoutSeconds` | After this time a test counts as hung | `30` |

Two things to know when you link GoogleTest on QNX 8.0: the shipped `libgtest.so` is built with libc++, so link with `q++ -Vgcc_ntox86_64_cxx` (the `_gpp` variant ends in undefined `std::__2` references), and add `-lregex`. `sample/Makefile` shows the full line.

## Where QNX is used

For reviewers, these are the QNX-specific parts:

| What | Where |
|---|---|
| One process per test, slog2 lines read per process with `slog2info -S -l /dev/shmem/slogger2/<set>.<pid>` | `buildRunCommand` in `src/core/remote.ts`, parsed by `src/core/slog2.ts` |
| Thread states of a hung test from the process manager (`pidin -p <pid> -F "%b\|%h\|%J\|%B\|%K"`), with what each thread is blocked on and its last kernel call | `snapshotAndKill` in `src/runner.ts`, `src/core/pidin.ts` |
| Deploy that works while the old program is still loaded (QNX answers "Resource busy" to an overwrite) | `deploy` in `src/runner.ts` |
| Cross-build with `qcc`/`q++` for `gcc_ntox86_64`, GoogleTest from the SDP, slog2 | `sample/Makefile` |
| Native message passing server and client (`ChannelCreate`, `ConnectAttach`, `MsgSend`, `MsgReceive`, `MsgReply`, `MsgError`, pulses) and `slog2_register` | `sample/src/thermostat.c`, `sample/test/thermostat_test.cpp` |
| QEMU start for a `mkqnximage` image without a bridge | `scripts/run-target.sh` |
| Tests that run against a running QNX 8.0 target (QEMU) | `test/integration/target.test.ts`, `e2e/explorer.e2e.mjs` |

## Tests

```
npm test                 # unit tests
QTE_TARGET=1 npm test    # also the tests that need the QNX target on port 2222
npm run e2e              # a real VS Code with the extension, driven against the target (needs xvfb-run)
```

The target tests and the end-to-end check expect the sample as it is in the repository, with its bug. If you fixed it while following the codelab, run `git checkout sample/src/thermostat.c` first.

The end-to-end check starts VS Code, opens the sample, waits for the tests to appear, runs them from the Test Explorer, and checks the result counts, the slog2 lines in the Test Results panel and the thread states of the hung test.

## How it works

```
VS Code Test Explorer / command line (dist/cli.js)
        │  build (qcc, q++)          on the host
        │  scp program + libraries   to a staging folder, then renamed into place
        ▼
QNX 8.0 target (SSH)
   ./my_test --gtest_list_tests --gtest_output=json:<file>      → the tree
   ./my_test --gtest_filter=<one test> --gtest_output=json:<file>   one process per test
   slog2info -S -l /dev/shmem/slogger2/<set>.<pid>       → log lines of that test
   pidin -p <pid> -F ...   then kill                     → only when the test hangs
```

## License

MIT. An independent open-source project, not an official QNX product.

Made by **Wageesha Tripathi** · [LinkedIn](https://www.linkedin.com/in/wst2002/) · [Email](mailto:tripathiwageesha2002@gmail.com) · [GitHub](https://github.com/WST2002)
