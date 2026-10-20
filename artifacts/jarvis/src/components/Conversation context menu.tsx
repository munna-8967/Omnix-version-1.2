import { useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Pencil, Pin, PinOff, Trash2, Upload } from "lucide-react";
import {
  getGetOpenaiConversationQueryKey,
  getListOpenaiConversationsQueryKey,
  useDeleteOpenaiConversation,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import {
  downloadConversationBackup,
  readBackupFile,
  renameConversation,
  restoreConversation,
} from "@/lib/conversation-api";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ConversationContextMenuProps {
  conversationId: number;
  title: string;
  pinned: boolean;
  onTogglePin: () => "pinned" | "unpinned" | null;
  /** Called after the conversation was deleted (e.g. to leave the chat page if it was open). */
  onDeleted?: () => void;
  children: ReactNode;
}

const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE_PX = 8;

/**
 * Wraps a sidebar chat row. Right-click, long-press (touch) or long-press with the mouse
 * opens: Pin, Rename, Download backup, Restore from backup, Delete.
 */
export default function ConversationContextMenu({
  conversationId,
  title,
  pinned,
  onTogglePin,
  onDeleted,
  children,
}: ConversationContextMenuProps) {
  const [, setLocation] = useLocation();
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteConversation = useDeleteOpenaiConversation();

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(title);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<"backup" | "restore" | null>(null);

  const rowRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pressTimer = useRef<number | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  // After a long press the browser still sends a click to the row; swallow it so the chat does not open.
  const swallowNextClick = useRef(false);

  function cancelPress() {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressOrigin.current = null;
  }

  // Mouse long-press. Touch long-press and right-click are handled by the menu component itself.
  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    swallowNextClick.current = false;
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const { clientX, clientY } = event;
    pressOrigin.current = { x: clientX, y: clientY };
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      swallowNextClick.current = true;
      rowRef.current?.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX, clientY, button: 2 }),
      );
    }, LONG_PRESS_MS);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const origin = pressOrigin.current;
    if (!origin) return;
    if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > MOVE_TOLERANCE_PX) cancelPress();
  }

  function togglePinned() {
    const result = onTogglePin();
    if (!result) {
      toast({ title: "Pinning is unavailable in this browser", variant: "destructive" });
      return;
    }
    toast({
      title: result === "pinned" ? "Pinned on this device" : "Unpinned",
      description: result === "pinned" ? "Pins are stored only in this browser." : undefined,
    });
  }

  async function submitRename() {
    const next = renameValue.replace(/\s+/g, " ").trim();
    if (!next) return;
    if (next === title) {
      setRenameOpen(false);
      return;
    }
    setRenaming(true);
    try {
      await renameConversation(conversationId, next, getToken);
      await queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(conversationId) });
      setRenameOpen(false);
      toast({ title: "Chat renamed" });
    } catch (error) {
      toast({
        title: "Could not rename chat",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setRenaming(false);
    }
  }

  async function backup() {
    setBusy("backup");
    try {
      await downloadConversationBackup(conversationId);
      toast({ title: "Backup downloaded", description: "The conversation and message metadata are included." });
    } catch {
      toast({ title: "Could not export conversation", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  async function restoreFrom(file: File) {
    setBusy("restore");
    try {
      const backupJson = await readBackupFile(file);
      const restored = await restoreConversation(backupJson, getToken);
      await queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      toast({
        title: "Conversation restored",
        description: `“${restored.title}” was added as a new chat (${restored.messageCount} messages).`,
      });
      setLocation(`/chat/${restored.id}`);
    } catch (error) {
      toast({
        title: "Could not restore backup",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    } finally {
      setBusy(null);
    }
  }

  async function deleteConfirmed() {
    try {
      await deleteConversation.mutateAsync({ id: conversationId });
      await queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      queryClient.removeQueries({ queryKey: getGetOpenaiConversationQueryKey(conversationId) });
      if (pinned) onTogglePin();
      setConfirmDelete(false);
      toast({ title: "Conversation deleted" });
      onDeleted?.();
    } catch {
      toast({ title: "Could not delete conversation", variant: "destructive" });
    }
  }

  return (
    <>
      <ContextMenu onOpenChange={(open) => { if (open) swallowNextClick.current = true; }}>
        <ContextMenuTrigger asChild>
          <div
            ref={rowRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onKeyDown={() => { swallowNextClick.current = false; }}
            onClickCapture={(event) => {
              if (!swallowNextClick.current) return;
              swallowNextClick.current = false;
              event.preventDefault();
              event.stopPropagation();
            }}
            className="select-none"
          >
            {children}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">
          <ContextMenuItem onSelect={togglePinned}>
            {pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
            {pinned ? "Unpin on this device" : "Pin on this device"}
          </ContextMenuItem>
          <ContextMenuItem
            onSelect={() => {
              setRenameValue(title);
              setRenameOpen(true);
            }}
          >
            <Pencil className="mr-2 h-4 w-4" />
            Rename…
          </ContextMenuItem>
          <ContextMenuItem disabled={busy !== null} onSelect={() => void backup()}>
            <Download className="mr-2 h-4 w-4" />
            {busy === "backup" ? "Preparing backup…" : "Download JSON backup"}
          </ContextMenuItem>
          <ContextMenuItem disabled={busy !== null} onSelect={() => fileInputRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />
            {busy === "restore" ? "Restoring…" : "Restore from backup…"}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 className="mr-2 h-4 w-4" />
            Delete conversation…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ""; // allow choosing the same file again later
          if (file) void restoreFrom(file);
        }}
      />

      <Dialog open={renameOpen} onOpenChange={(open) => { if (!renaming) setRenameOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitRename();
            }}
          >
            <DialogHeader>
              <DialogTitle>Rename chat</DialogTitle>
              <DialogDescription>Choose a name that will show in your sidebar.</DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              maxLength={120}
              aria-label="Chat name"
              className="my-4"
            />
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={renaming} onClick={() => setRenameOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={renaming || !renameValue.trim()}>
                {renaming ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              “{title}” and its messages will be permanently deleted. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteConversation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteConversation.isPending}
              onClick={(event) => {
                event.preventDefault();
                void deleteConfirmed();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteConversation.isPending ? "Deleting…" : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
