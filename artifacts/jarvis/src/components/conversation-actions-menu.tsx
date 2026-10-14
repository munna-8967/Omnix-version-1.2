import { useState } from "react";
import { Download, MoreHorizontal, Pin, PinOff, Trash2 } from "lucide-react";
import { getOpenaiConversation, getGetOpenaiConversationQueryKey, getListOpenaiConversationsQueryKey, useDeleteOpenaiConversation } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface ConversationActionsMenuProps {
  conversationId: number;
  title: string;
  pinned: boolean;
  onTogglePin: () => "pinned" | "unpinned" | null;
  onDeleted?: () => void;
}

function safeFilename(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "conversation";
}

export default function ConversationActionsMenu({
  conversationId,
  title,
  pinned,
  onTogglePin,
  onDeleted,
}: ConversationActionsMenuProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exporting, setExporting] = useState(false);
  const deleteConversation = useDeleteOpenaiConversation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  async function exportBackup() {
    setExporting(true);
    try {
      const conversation = await getOpenaiConversation(conversationId);
      const backup = {
        format: "omnix-conversation-backup",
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
      toast({ title: "Backup downloaded", description: "The conversation and message metadata are included." });
    } catch {
      toast({ title: "Could not export conversation", variant: "destructive" });
    } finally {
      setExporting(false);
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

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            onClick={(event) => event.stopPropagation()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`Conversation options for ${title}`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={togglePinned}>
            {pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
            {pinned ? "Unpin on this device" : "Pin on this device"}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={exporting} onSelect={() => void exportBackup()}>
            <Download className="mr-2 h-4 w-4" />
            {exporting ? "Preparing backup…" : "Download JSON backup"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setConfirmDelete(true)}>
            <Trash2 className="mr-2 h-4 w-4" />
            Delete conversation…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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
