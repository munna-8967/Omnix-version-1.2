import {
  getCreateOpenaiConversationUrl,
  getDeleteOpenaiConversationUrl,
  getOpenaiConversation,
} from "@workspace/api-client-react";

type TokenGetter = () => Promise<string | null>;

const BACKUP_FORMAT = "omnix-conversation-backup";
const MAX_BACKUP_FILE_BYTES = 8 * 1024 * 1024;

async function send<T>(url: string, method: "PATCH" | "POST", body: unknown, getToken: TokenGetter): Promise<T> {
  const token = await getToken();
  const response = await fetch(url, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: unknown };
      if (typeof data.error === "string") message = data.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

export function renameConversation(id: number, title: string, getToken: TokenGetter) {
  return send<{ id: number; title: string; createdAt: string }>(getDeleteOpenaiConversationUrl(id), "PATCH", { title }, getToken);
}

export function restoreConversation(backup: unknown, getToken: TokenGetter) {
  return send<{ id: number; title: string; messageCount: number }>(
    `${getCreateOpenaiConversationUrl()}/restore`,
    "POST",
    backup,
    getToken,
  );
}

function safeFilename(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "conversation";
}

/** Downloads a JSON backup of one conversation (same format as the chat page's backup option). */
export async function downloadConversationBackup(conversationId: number): Promise<void> {
  const conversation = await getOpenaiConversation(conversationId);
  const backup = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    conversation: {
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      messages: conversation.messages.map((message) => ({
        id: message.id,
        conversationId: message.conversationId,
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
      })),
    },
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = `omnix-${safeFilename(conversation.title)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/** Reads a backup file chosen by the user. Throws an Error with a readable message if it is not a backup. */
export async function readBackupFile(file: File): Promise<unknown> {
  if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error("That file is too large to be a conversation backup.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || (parsed as { format?: unknown }).format !== BACKUP_FORMAT) {
    throw new Error("That file is not an OMNIX conversation backup.");
  }
  return parsed;
}
