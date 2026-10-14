const PENDING_PROMPT_PREFIX = "omnix:pending-chat-prompt:";

export function savePendingChatPrompt(conversationId: number, prompt: string) {
  try {
    window.sessionStorage.setItem(`${PENDING_PROMPT_PREFIX}${conversationId}`, prompt);
    return true;
  } catch {
    return false;
  }
}

export function consumePendingChatPrompt(conversationId: number) {
  try {
    const key = `${PENDING_PROMPT_PREFIX}${conversationId}`;
    const prompt = window.sessionStorage.getItem(key);
    if (prompt) window.sessionStorage.removeItem(key);
    return prompt;
  } catch {
    return null;
  }
}
