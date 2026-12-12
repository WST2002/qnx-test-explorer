import { describe, expect, it } from "vitest";
import { describeThread, parseThreads } from "../src/core/pidin.js";

const snapshot = [
  "tid|thread name         |STATE         |Blocked                     |kernel call      ",
  "  1|1                   |SEND          |1228821                     |msg_sendv",
  "  2|reader              |MUTEX         |1228821-01 #1               |sync_mutex_lock",
  "  3|3                   |RUNNING       |                            |",
  ""
].join("\n");

describe("parseThreads", () => {
  it("reads id, name, state, what it waits on and the last kernel call of each thread", () => {
    expect(parseThreads(snapshot)).toEqual([
      { tid: 1, name: "1", state: "SEND", blockedOn: "1228821", kernelCall: "msg_sendv" },
      { tid: 2, name: "reader", state: "MUTEX", blockedOn: "1228821-01 #1", kernelCall: "sync_mutex_lock" },
      { tid: 3, name: "3", state: "RUNNING", blockedOn: "", kernelCall: "" }
    ]);
  });

  it("gives no threads when the process is already gone", () => {
    expect(parseThreads("pidin: couldn't find 1228821\n")).toEqual([]);
  });
});

describe("describeThread", () => {
  it("explains a thread that waits for a server to receive its message", () => {
    expect(describeThread({ tid: 1, name: "1", state: "SEND", blockedOn: "1228821", kernelCall: "msg_sendv" })).toBe(
      "thread 1: SEND-blocked, its message to pid 1228821 was not received yet (last kernel call msg_sendv)"
    );
  });

  it("explains a thread that waits for a reply", () => {
    expect(describeThread({ tid: 4, name: "worker", state: "REPLY", blockedOn: "4102", kernelCall: "msg_sendv" })).toBe(
      "thread 4 (worker): REPLY-blocked, pid 4102 received its message and has not replied (last kernel call msg_sendv)"
    );
  });

  it("explains a thread that waits for a mutex", () => {
    expect(describeThread({ tid: 2, name: "reader", state: "MUTEX", blockedOn: "1228821-01 #1", kernelCall: "sync_mutex_lock" })).toBe(
      "thread 2 (reader): MUTEX-blocked, the mutex is held by 1228821-01 #1 (last kernel call sync_mutex_lock)"
    );
  });

  it("names the state of any other thread", () => {
    expect(describeThread({ tid: 3, name: "3", state: "RUNNING", blockedOn: "", kernelCall: "" })).toBe("thread 3: RUNNING");
  });
});
