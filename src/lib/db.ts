import "server-only";

import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

export function usingLocalDatabase(): boolean {
  return databaseUrl === "";
}

type Row = Record<string, unknown>;

export type Sql = <T extends Row = Row>(text: string, params?: unknown[]) => Promise<T[]>;

let pool: pg.Pool | undefined;

// Pages and route handlers load separate copies of this module, so the in-memory
// database must live on globalThis or each would see its own empty ledger.
type LocalStore = { db?: Promise<PGlite>; chain: Promise<unknown> };
const store = ((globalThis as { __everyRupeeLocal?: LocalStore }).__everyRupeeLocal ??= { chain: Promise.resolve() });

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = store.chain.then(fn, fn);
  store.chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function sql<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await pool.query(text, params)).rows as T[];
  }
  return exclusive(async () => {
    const db = await startLocal();
    return (await db.query<T>(text, params)).rows;
  });
}

export async function withTransaction<T>(fn: (query: Sql) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await pool.connect();
    try {
      await client.query("begin");
      const query = (async (text: string, params: unknown[] = []) =>
        (await client.query(text, params)).rows as Row[]) as Sql;

      const result = await fn(query);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  return exclusive(async () => {
    const db = await startLocal();
    await db.exec("begin");
    try {
      const query = (async (text: string, params: unknown[] = []) =>
        (await db.query(text, params)).rows as Row[]) as Sql;
      const result = await fn(query);
      await db.exec("commit");
      return result;
    } catch (error) {
      await db.exec("rollback");
      throw error;
    }
  });
}

async function startLocal(): Promise<PGlite> {
  store.db ??= openLocal().catch((error: unknown) => {
    store.db = undefined;
    throw error;
  });
  return store.db;
}

async function openLocal(): Promise<PGlite> {
  const db = new PGlite();
  const files = (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(`migrations/${file}`, "utf8"));
  }
  return db;
}
