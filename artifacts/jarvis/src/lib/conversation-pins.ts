import { useCallback, useMemo, useSyncExternalStore } from "react";

const STORAGE_PREFIX = "omnix:pinned-conversations:";

function storageKey(userId: string) {
  return `${STORAGE_PREFIX}${encodeURIComponent(userId)}`;
}

function eventName(userId: string) {
  return `omnix:pinned-conversations-changed:${encodeURIComponent(userId)}`;
}

function readSnapshot(userId: string) {
  try {
    return window.localStorage.getItem(storageKey(userId)) ?? "[]";
  } catch {
    return "[]";
  }
}

function parseIds(value: string): number[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => Number.isSafeInteger(id) && id > 0);
  } catch {
    return [];
  }
}

export function useConversationPins(userId?: string) {
  const subscribe = useCallback((listener: () => void) => {
    if (!userId || typeof window === "undefined") return () => {};

    const key = storageKey(userId);
    const localEventName = eventName(userId);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === key) listener();
    };
    const handleLocalChange = () => listener();
    window.addEventListener("storage", handleStorage);
    window.addEventListener(localEventName, handleLocalChange);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(localEventName, handleLocalChange);
    };
  }, [userId]);

  const getSnapshot = useCallback(() => {
    if (!userId || typeof window === "undefined") return "[]";
    return readSnapshot(userId);
  }, [userId]);

  const serializedIds = useSyncExternalStore(subscribe, getSnapshot, () => "[]");
  const pinnedIds = useMemo(() => new Set(parseIds(serializedIds)), [serializedIds]);

  const togglePin = useCallback((conversationId: number): "pinned" | "unpinned" | null => {
    if (!userId || typeof window === "undefined") return null;

    const ids = new Set(parseIds(readSnapshot(userId)));
    const isNowPinned = !ids.has(conversationId);
    if (isNowPinned) ids.add(conversationId);
    else ids.delete(conversationId);

    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify([...ids]));
      window.dispatchEvent(new Event(eventName(userId)));
      return isNowPinned ? "pinned" : "unpinned";
    } catch {
      return null;
    }
  }, [userId]);

  return { pinnedIds, togglePin };
}
