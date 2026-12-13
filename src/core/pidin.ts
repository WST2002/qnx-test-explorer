export interface ThreadState {
  tid: number;
  name: string;
  state: string;
  blockedOn: string;
  kernelCall: string;
}

/** Format string for `pidin -p <pid> -F`, matching what parseThreads reads. */
export const PIDIN_FORMAT = "%b|%h|%J|%B|%K";

export function parseThreads(text: string): ThreadState[] {
  const threads: ThreadState[] = [];
  for (const raw of text.split("\n")) {
    const cells = raw.split("|").map((cell) => cell.trim());
    if (cells.length === 5 && /^\d+$/.test(cells[0])) {
      threads.push({ tid: Number(cells[0]), name: cells[1], state: cells[2], blockedOn: cells[3], kernelCall: cells[4] });
    }
  }
  return threads;
}

export function describeThread(thread: ThreadState): string {
  const label = thread.name === String(thread.tid) ? `thread ${thread.tid}` : `thread ${thread.tid} (${thread.name})`;
  const call = thread.kernelCall === "" ? "" : ` (last kernel call ${thread.kernelCall})`;
  const reason = reasonOf(thread);
  if (reason !== undefined) {
    return `${label}: ${thread.state}-blocked, ${reason}${call}`;
  }
  if (thread.blockedOn !== "") {
    return `${label}: ${thread.state}-blocked on ${thread.blockedOn}${call}`;
  }
  return `${label}: ${thread.state}${call}`;
}

function reasonOf(thread: ThreadState): string | undefined {
  switch (thread.state) {
    case "SEND":
      return `its message to pid ${thread.blockedOn} was not received yet`;
    case "REPLY":
      return `pid ${thread.blockedOn} received its message and has not replied`;
    case "RECEIVE":
      return `no message arrived on channel ${thread.blockedOn}`;
    case "MUTEX":
      return `the mutex is held by ${thread.blockedOn}`;
    default:
      return undefined;
  }
}
