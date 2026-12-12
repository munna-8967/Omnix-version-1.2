import { drizzle as drizzlePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}
const connectionString = process.env.DATABASE_URL;

type AppDb = NodePgDatabase<typeof schema>;
let pool: pg.Pool;
let db: AppDb;

if (process.env.DB_DRIVER === "neon-ws") {
  // Talks to Neon over a WebSocket on port 443 instead of the usual Postgres port 5432.
  // Use it when a network blocks port 5432 (the connection then hangs or is reset).
  // Turn it on by adding DB_DRIVER=neon-ws to .env. Transactions keep working.
  const { Pool: NeonPool, neonConfig } = await import("@neondatabase/serverless");
  const { drizzle: drizzleNeon } = await import("drizzle-orm/neon-serverless");
  const { default: ws } = await import("ws");
  neonConfig.webSocketConstructor = ws;
  const neonPool = new NeonPool({ connectionString });
  // An idle connection that dies must not crash the server; the next query reconnects.
  neonPool.on("error", () => {});
  pool = neonPool as unknown as pg.Pool;
  db = drizzleNeon(neonPool, { schema }) as unknown as AppDb;
} else {
  pool = new pg.Pool({ connectionString });
  db = drizzlePg(pool, { schema });
}

export { pool, db };
export * from "./schema";
