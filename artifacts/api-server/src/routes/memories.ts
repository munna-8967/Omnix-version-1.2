import { Router, type IRouter } from "express";
import { requireAuth, getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { memoriesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import {
  MAX_MEMORIES_PER_USER,
  MAX_MEMORY_LENGTH,
  isDuplicateMemory,
  sanitizeMemoryCategory,
  sanitizeMemoryContent,
} from "../lib/memoryHelpers";

const router: IRouter = Router();

type MemoryRow = typeof memoriesTable.$inferSelect;
const toJson = (m: MemoryRow) => ({
  id: m.id,
  content: m.content,
  category: m.category,
  createdAt: m.createdAt,
});

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

router.get("/memories", requireAuth(), async (req, res) => {
  const userId = getAuth(req).userId!;
  const rows = await db
    .select()
    .from(memoriesTable)
    .where(eq(memoriesTable.userId, userId))
    .orderBy(desc(memoriesTable.createdAt));
  res.json(rows.map(toJson));
});

router.post("/memories", requireAuth(), async (req, res) => {
  const userId = getAuth(req).userId!;
  const body = (req.body ?? {}) as { content?: unknown; category?: unknown };
  const content = sanitizeMemoryContent(body.content);
  if (!content) {
    res.status(400).json({ error: `A memory must be 1 to ${MAX_MEMORY_LENGTH} characters.` });
    return;
  }
  const existing = await db
    .select({ content: memoriesTable.content })
    .from(memoriesTable)
    .where(eq(memoriesTable.userId, userId));
  if (existing.length >= MAX_MEMORIES_PER_USER) {
    res.status(400).json({ error: `Memory is full (${MAX_MEMORIES_PER_USER}). Delete some memories first.` });
    return;
  }
  if (isDuplicateMemory(content, existing.map((row) => row.content))) {
    res.status(409).json({ error: "This memory is already saved." });
    return;
  }
  const [created] = await db
    .insert(memoriesTable)
    .values({ userId, content, category: sanitizeMemoryCategory(body.category) })
    .returning();
  res.status(201).json(toJson(created!));
});

router.patch("/memories/:id", requireAuth(), async (req, res) => {
  const userId = getAuth(req).userId!;
  const id = parseId(String(req.params.id));
  if (id === null) {
    res.status(400).json({ error: "Invalid memory id." });
    return;
  }
  const body = (req.body ?? {}) as { content?: unknown; category?: unknown };
  const updates: { content?: string; category?: string } = {};

  if (body.content !== undefined) {
    const content = sanitizeMemoryContent(body.content);
    if (!content) {
      res.status(400).json({ error: `A memory must be 1 to ${MAX_MEMORY_LENGTH} characters.` });
      return;
    }
    const others = await db
      .select({ id: memoriesTable.id, content: memoriesTable.content })
      .from(memoriesTable)
      .where(eq(memoriesTable.userId, userId));
    if (isDuplicateMemory(content, others.filter((row) => row.id !== id).map((row) => row.content))) {
      res.status(409).json({ error: "This memory is already saved." });
      return;
    }
    updates.content = content;
  }
  if (body.category !== undefined) {
    updates.category = sanitizeMemoryCategory(body.category);
  }
  if (updates.content === undefined && updates.category === undefined) {
    res.status(400).json({ error: "Nothing to update." });
    return;
  }

  const [updated] = await db
    .update(memoriesTable)
    .set(updates)
    .where(and(eq(memoriesTable.id, id), eq(memoriesTable.userId, userId)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Memory not found." });
    return;
  }
  res.json(toJson(updated));
});

router.delete("/memories/:id", requireAuth(), async (req, res) => {
  const userId = getAuth(req).userId!;
  const id = parseId(String(req.params.id));
  if (id === null) {
    res.status(400).json({ error: "Invalid memory id." });
    return;
  }
  await db
    .delete(memoriesTable)
    .where(and(eq(memoriesTable.id, id), eq(memoriesTable.userId, userId)));
  res.status(204).end();
});

export default router;
