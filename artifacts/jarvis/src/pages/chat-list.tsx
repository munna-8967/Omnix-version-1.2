import { motion } from "framer-motion";
import { MessageSquare, Plus, Search, ArrowUpRight, Pin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { useState } from "react";
import {
  useListOpenaiConversations,
  useCreateOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser } from "@clerk/react";
import { useConversationPins } from "@/lib/conversation-pins";
import ConversationActionsMenu from "@/components/conversation-actions-menu";

export default function ChatListPage() {
  const { data: conversations, isLoading } = useListOpenaiConversations();
  const createConversation = useCreateOpenaiConversation();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { user } = useUser();
  const { pinnedIds, togglePin } = useConversationPins(user?.id);
  const [search, setSearch] = useState("");

  async function handleNew() {
    const conv = await createConversation.mutateAsync({ data: { title: "New conversation" } });
    queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
    setLocation(`/chat/${conv.id}`);
  }

  const filtered = (conversations ?? [])
    .filter((c) => c.title.toLowerCase().includes(search.toLowerCase()))
    .sort((left, right) => Number(pinnedIds.has(right.id)) - Number(pinnedIds.has(left.id)));

  return (
    <div className="p-5 sm:p-8 max-w-4xl mx-auto">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex items-start justify-between gap-4 mb-2">
          <div>
            <p className="text-xs text-primary tracking-[0.2em] uppercase">Your conversations</p>
            <h1 className="text-3xl font-semibold text-foreground tracking-tight mt-2">Chat history</h1>
            <p className="text-sm text-muted-foreground mt-2">Pick up a thought where you left it.</p>
          </div>
          <Button onClick={handleNew} disabled={createConversation.isPending} className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-xl px-4" data-testid="button-newconversation">
            <Plus className="w-4 h-4 mr-2" /> <span className="hidden sm:inline">New chat</span><span className="sm:hidden">New</span>
          </Button>
        </div>
      </motion.div>

      <div className="relative mb-5">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder="Search conversations" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10 h-11 bg-card border-border rounded-xl focus:border-primary/50" data-testid="input-search" />
      </div>

      <div className="space-y-2">
        {isLoading ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[72px] w-full bg-muted rounded-2xl" />) : filtered.length > 0 ? filtered.map((conv, i) => (
          <motion.div key={conv.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} onClick={() => setLocation(`/chat/${conv.id}`)} className="omni-card p-4 rounded-2xl cursor-pointer group flex items-center justify-between gap-3" data-testid={`conv-item-${conv.id}`}>
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0"><MessageSquare className="w-4 h-4 text-primary" /></div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-medium text-foreground group-hover:text-primary transition-colors truncate">
                  {pinnedIds.has(conv.id) && <Pin className="h-3 w-3 shrink-0 text-primary" />}
                  <span className="truncate">{conv.title}</span>
                </p>
                <p className="text-xs text-muted-foreground mt-1">{new Date(conv.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <ArrowUpRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-primary transition-colors hidden sm:block" />
              <ConversationActionsMenu
                conversationId={conv.id}
                title={conv.title}
                pinned={pinnedIds.has(conv.id)}
                onTogglePin={() => togglePin(conv.id)}
              />
            </div>
          </motion.div>
        )) : (
          <div className="omni-card rounded-2xl text-center py-16 px-6">
            <MessageSquare className="w-10 h-10 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-foreground font-medium">{search ? "Nothing matched that search" : "No conversations yet"}</p>
            <p className="text-sm text-muted-foreground mt-2">{search ? "Try another phrase." : "Start with one small question."}</p>
            {!search && <Button onClick={handleNew} className="mt-5 bg-primary/10 text-primary border border-primary/30 hover:bg-primary/15 rounded-xl" variant="outline" data-testid="button-firstchat">Start a conversation</Button>}
          </div>
        )}
      </div>
    </div>
  );
}