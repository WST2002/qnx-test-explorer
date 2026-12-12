import { describe, expect, it } from "vitest";
import { parseSlog2 } from "../src/core/slog2.js";

const dump = [
  "Dec 12 13:14:56.827             thermostat.1409045              control*     4   SLOG2_WARNING  unknown message type 513 rejected",
  "Dec 12 13:14:56.827             thermostat.1409045              control      3    SLOG2_NOTICE  pulse or error on channel 1: server stops",
  "Dec 12 13:11:36.395         sshd_session.565250..1                 slog*     0      SLOG2_INFO  <38>Dec 12 13:11:36 sshd-session[565250-1]: Accepted publickey",
  ""
].join("\n");

describe("parseSlog2", () => {
  it("reads time, buffer set, pid, buffer, code, severity and text of each line", () => {
    expect(parseSlog2(dump)[0]).toEqual({
      time: "Dec 12 13:14:56.827",
      bufferSet: "thermostat",
      pid: 1409045,
      buffer: "control",
      code: 4,
      severity: "WARNING",
      text: "unknown message type 513 rejected"
    });
  });

  it("drops the marker that slog2info puts on the first line of a buffer", () => {
    expect(parseSlog2(dump).map((l) => l.buffer)).toEqual(["control", "control", "slog"]);
  });

  it("reads the pid of a buffer set that has an instance suffix", () => {
    const line = parseSlog2(dump)[2];
    expect(line.bufferSet).toBe("sshd_session");
    expect(line.pid).toBe(565250);
    expect(line.text).toBe("<38>Dec 12 13:11:36 sshd-session[565250-1]: Accepted publickey");
  });

  it("skips lines that are not log lines", () => {
    expect(parseSlog2("slog2info: no buffers\n\n")).toEqual([]);
  });
});
