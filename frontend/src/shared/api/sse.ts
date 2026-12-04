/** One Server-Sent Event: the `event:` name (default `message`) and its joined `data:` lines. */
type SseMessage = { event: string; data: string };

/**
 * Incremental SSE parser. Feed it text chunks in any split (an event may be cut anywhere, even
 * between `\r` and `\n`); it returns the complete events found so far. Comment lines (`:`) and
 * events without `data` are dropped. An event still open when the stream ends is never dispatched
 * (the spec only dispatches on a blank line).
 */
class SseParser {
  private buffer = "";
  private event = "";
  private data: string[] = [];

  push(chunk: string): SseMessage[] {
    this.buffer += chunk;
    const messages: SseMessage[] = [];
    // A trailing "\r" may be the first half of "\r\n": keep it for the next chunk.
    const end = this.buffer.endsWith("\r") ? this.buffer.length - 1 : this.buffer.length;
    const complete = this.buffer.slice(0, end);
    this.buffer = this.buffer.slice(end);
    const lines = complete.split(/\r\n|\r|\n/);
    // The last piece has no line terminator yet.
    this.buffer = (lines.pop() ?? "") + this.buffer;
    for (const line of lines) {
      const message = this.line(line);
      if (message) messages.push(message);
    }
    return messages;
  }

  private line(line: string): SseMessage | null {
    if (line === "") {
      const message =
        this.data.length > 0
          ? { event: this.event || "message", data: this.data.join("\n") }
          : null;
      this.event = "";
      this.data = [];
      return message;
    }
    if (line.startsWith(":")) return null;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") this.event = value;
    else if (field === "data") this.data.push(value);
    return null;
  }
}

export { SseParser };
export type { SseMessage };
