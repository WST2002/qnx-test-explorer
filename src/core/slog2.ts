export interface Slog2Line {
  time: string;
  bufferSet: string;
  pid: number;
  buffer: string;
  code: number;
  severity: string;
  text: string;
}

// Example: "Dec 12 13:14:56.827   thermostat.1409045   control*   4   SLOG2_WARNING  text"
const LINE =
  /^(\w{3} [ \d]\d \d{2}:\d{2}:\d{2}\.\d{3})\s+(\S+?)\.(\d+)(?:\.\.\d+)?\s+(\S+?)\*?\s+(\d+)\s+SLOG2_(\w+) {2}(.*)$/;

export function parseSlog2(text: string): Slog2Line[] {
  const lines: Slog2Line[] = [];
  for (const raw of text.split("\n")) {
    const match = LINE.exec(raw.trimEnd());
    if (match !== null) {
      lines.push({
        time: match[1],
        bufferSet: match[2],
        pid: Number(match[3]),
        buffer: match[4],
        code: Number(match[5]),
        severity: match[6],
        text: match[7]
      });
    }
  }
  return lines;
}
