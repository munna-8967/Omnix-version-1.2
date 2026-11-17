import { cn } from "@/lib/utils";

export default function MessageBody({ content }: { content: string }) {
  const blocks: Array<{ type: "text"; value: string } | { type: "code"; value: string; language: string }> = [];
  const fencePattern = /```([^\n`]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fencePattern.exec(content)) !== null) {
    if (match.index > lastIndex) blocks.push({ type: "text", value: content.slice(lastIndex, match.index) });
    blocks.push({ type: "code", value: match[2].replace(/\n$/, ""), language: match[1].trim() });
    lastIndex = fencePattern.lastIndex;
  }
  if (lastIndex < content.length) blocks.push({ type: "text", value: content.slice(lastIndex) });

  function renderTextBlock(value: string, blockIndex: number) {
    const lines = value.split("\n");
    const output: React.ReactNode[] = [];
    let paragraph: string[] = [];
    let listItems: Array<{ text: string; ordered: boolean }> = [];

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const text = paragraph.join(" ").trim();
      if (text) output.push(<p key={`p-${blockIndex}-${output.length}`} className="m-0">{renderInline(text)}</p>);
      paragraph = [];
    };
    const flushList = () => {
      if (!listItems.length) return;
      const ordered = listItems[0].ordered;
      const items = listItems;
      const List = ordered ? "ol" : "ul";
      output.push(
        <List key={`list-${blockIndex}-${output.length}`} className={cn("my-2 space-y-1 pl-5", ordered ? "list-decimal" : "list-disc")}>
          {items.map((item, index) => <li key={index} className="pl-1">{renderInline(item.text)}</li>)}
        </List>
      );
      listItems = [];
    };

    lines.forEach((line) => {
      const bullet = line.match(/^\s*[-*]\s+(.+)$/);
      const number = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (bullet || number) {
        flushParagraph();
        const ordered = Boolean(number);
        if (listItems.length && listItems[0].ordered !== ordered) flushList();
        listItems.push({ text: (bullet ?? number)![1], ordered });
        return;
      }
      flushList();
      if (!line.trim()) {
        flushParagraph();
        return;
      }
      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        flushParagraph();
        output.push(<h3 key={`h-${blockIndex}-${output.length}`} className="m-0 text-[1.02em] font-semibold text-foreground">{renderInline(heading[2])}</h3>);
        return;
      }
      paragraph.push(line.trim());
    });
    flushList();
    flushParagraph();
    return output;
  }

  function renderInline(text: string) {
    return text.split(/(`[^`]+`)/g).map((part, index) =>
      part.startsWith("`") && part.endsWith("`")
        ? <code key={index} className="rounded-md border border-border/70 bg-background/70 px-1.5 py-0.5 font-mono text-[0.9em] text-primary">{part.slice(1, -1)}</code>
        : part
    );
  }

  return (
    <div className="chat-prose min-w-0 space-y-3 [overflow-wrap:anywhere]">
      {blocks.map((block, index) =>
        block.type === "code" ? (
          <div key={`code-${index}`} className="max-w-full overflow-hidden rounded-xl border border-border/70 bg-background/70">
            {block.language && <div className="border-b border-border/70 px-3 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">{block.language}</div>}
            <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-relaxed sm:text-[13px]"><code>{block.value}</code></pre>
          </div>
        ) : (
          <div key={`text-${index}`} className="space-y-2">{renderTextBlock(block.value, index)}</div>
        )
      )}
    </div>
  );
}
