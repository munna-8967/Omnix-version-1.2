const TIMESTAMP_MARKER_START = "[Sent at:";

export interface TimestampedHistoryEntry {
  role: "user" | "assistant";
  content: string;
  createdAt: Date | string;
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

function trailingMarkerPrefixLength(value: string): number {
  const maximumLength = Math.min(value.length, TIMESTAMP_MARKER_START.length - 1);

  for (let length = maximumLength; length > 0; length -= 1) {
    if (value.endsWith(TIMESTAMP_MARKER_START.slice(0, length))) {
      return length;
    }
  }

  return 0;
}

/**
 * Filters complete internal timestamp markers from streamed content. Potential
 * marker prefixes are held until the next chunk so they cannot leak at chunk
 * boundaries. An unfinished marker is discarded when the stream is flushed.
 */
export function createTimestampFilter() {
  let pending = "";
  let removeFollowingWhitespace = false;

  return {
    push(content: string): string {
      pending += content;
      let output = "";

      while (pending.length > 0) {
        if (removeFollowingWhitespace) {
          const whitespace = pending.match(/^\s*/)?.[0] ?? "";
          pending = pending.slice(whitespace.length);

          if (pending.length === 0) {
            return output;
          }

          removeFollowingWhitespace = false;
        }

        const markerIndex = pending.indexOf(TIMESTAMP_MARKER_START);

        if (markerIndex === -1) {
          const partialPrefixLength = trailingMarkerPrefixLength(pending);
          const safeLength = pending.length - partialPrefixLength;
          output += pending.slice(0, safeLength);
          pending = pending.slice(safeLength);
          return output;
        }

        if (markerIndex > 0) {
          output += pending.slice(0, markerIndex);
          pending = pending.slice(markerIndex);
        }

        const markerEnd = pending.indexOf("]", TIMESTAMP_MARKER_START.length);
        if (markerEnd === -1) {
          return output;
        }

        const markerBody = pending.slice(TIMESTAMP_MARKER_START.length, markerEnd);
        if (!markerBody.trim() || markerBody.includes("[")) {
          // Preserve malformed text, then continue scanning in case it contains
          // a separate, well-formed timestamp marker.
          output += pending.slice(0, TIMESTAMP_MARKER_START.length);
          pending = pending.slice(TIMESTAMP_MARKER_START.length);
          continue;
        }

        pending = pending.slice(markerEnd + 1);
        removeFollowingWhitespace = true;
      }

      return output;
    },

    flush(): string {
      // Any remaining text is either a possible split marker or an unfinished
      // marker. Neither should be emitted at end-of-stream.
      pending = "";
      removeFollowingWhitespace = false;
      return "";
    },
  };
}

export function stripTimestampMarkers(content: string): string {
  const filter = createTimestampFilter();
  return filter.push(content) + filter.flush();
}

function formatTimestamp(timestamp: Date | string): string {
  return timestamp instanceof Date ? timestamp.toISOString() : timestamp;
}

/**
 * Builds model history from copies of stored messages. Only user messages get
 * timestamp prefixes; leaked markers in historical assistant copies are
 * removed without mutating the database records.
 */
export function buildTimestampedChatHistory(
  history: readonly TimestampedHistoryEntry[],
  currentTimestamp: string,
  currentUserContent: string,
): ChatHistoryMessage[] {
  const historicalMessages = history.map((message) => ({
    role: message.role,
    content:
      message.role === "user"
        ? `[Sent at: ${formatTimestamp(message.createdAt)}]\n${message.content}`
        : stripTimestampMarkers(message.content),
  }));

  return [
    ...historicalMessages,
    {
      role: "user",
      content: `[Sent at: ${currentTimestamp}]\n${currentUserContent}`,
    },
  ];
}
