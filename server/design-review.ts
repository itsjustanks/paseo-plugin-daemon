import { createHash } from "node:crypto";
import { constants, openSync, fstatSync, closeSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type {
  PluginHandlerContext,
  PluginServerContext,
} from "@getpaseo/plugin/server";
import type { z } from "zod";
import {
  decisionHistory,
  decideReview,
  listReviews,
  reviewCapture,
  reviewImage,
  reviewSchema,
  saveReview,
} from "../shared/design-review";
import { chatPageDirectory } from "./chat-page";
import { loadComparisonImage, fingerprintImage } from "./visual-compare";
import { paseoHome } from "./memories/env";

type Row = Record<string, SQLOutputValue>;
const columns = "id, pair, savedAt, revision, verdict, reason";
function summary(row: Row) {
  return reviewSchema.parse({
    id: row.id,
    pair: JSON.parse(String(row.pair)),
    savedAt: row.savedAt,
    revision: row.revision,
    decision: row.verdict ? { verdict: row.verdict, reason: row.reason } : null,
  });
}

async function openStore(home: string, agent: string, write: boolean) {
  const sqlite = process.getBuiltinModule?.("node:sqlite") as
    typeof import("node:sqlite") | undefined;
  if (!sqlite && !write) return null;
  if (!sqlite)
    throw Error("Saving design reviews requires a host with Node SQLite.");
  const dir = await chatPageDirectory(home, agent, write);
  if (!dir.exists) return null;
  const path = join(dir.path, "design-reviews.sqlite");
  let fd: number;
  try {
    fd = openSync(
      path,
      (write ? constants.O_RDWR | constants.O_CREAT : constants.O_RDONLY) |
        constants.O_NOFOLLOW |
        constants.O_NONBLOCK,
      0o600,
    );
  } catch (e) {
    if (!write && (e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw Error("Review storage is unavailable.");
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.nlink !== 1) throw Error("Invalid review storage.");
  } finally {
    closeSync(fd);
  }
  const db = new sqlite.DatabaseSync(path, { readOnly: !write });
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (write)
      db.exec(`CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY, pair TEXT NOT NULL, savedAt TEXT NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0, verdict TEXT, reason TEXT);
      CREATE TABLE IF NOT EXISTS decisions (
      id TEXT NOT NULL, revision INTEGER NOT NULL, at TEXT NOT NULL, verdict TEXT NOT NULL, reason TEXT NOT NULL,
      PRIMARY KEY(id, revision));`);
    return db;
  } catch (e) {
    db.close();
    throw e;
  }
}

export function designReviews(home: string, load = loadComparisonImage) {
  async function withReview<T>(
    agent: string,
    writable: boolean,
    run: (db: DatabaseSync) => T,
  ) {
    const db = await openStore(home, agent, writable);
    if (!db) throw Error("Saved review unavailable in this chat.");
    try {
      return run(db);
    } finally {
      db.close();
    }
  }
  return {
    async save(input: z.infer<typeof saveReview.input>) {
      const { agentId, pair, beforeHash, afterHash } = input;
      const [before, after] = await Promise.all(
        [pair.before, pair.after].map((path) =>
          load({ agentId, path }).then(fingerprintImage),
        ),
      );
      if (before.hash !== beforeHash || after.hash !== afterHash)
        throw Error(
          "The captures changed. Reload the comparison before saving.",
        );
      const id = createHash("sha256")
        .update(JSON.stringify([pair, before.hash, after.hash]))
        .digest("hex");
      return withReview(agentId, true, (db) => {
        db.prepare(
          "INSERT INTO reviews (id,pair,savedAt,before,after) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        ).run(
          id,
          JSON.stringify(pair),
          new Date().toISOString(),
          before.uri,
          after.uri,
        );
        return { id };
      });
    },
    async list({ agentId, offset }: z.infer<typeof listReviews.input>) {
      const db = await openStore(home, agentId, false);
      if (!db) return { items: [], hasMore: false };
      try {
        const rows = db
          .prepare(
            `SELECT ${columns} FROM reviews ORDER BY savedAt DESC, id LIMIT 13 OFFSET ?`,
          )
          .all(offset);
        return {
          items: rows.slice(0, 12).map(summary),
          hasMore: rows.length > 12,
        };
      } finally {
        db.close();
      }
    },
    image({ agentId, id, side }: z.infer<typeof reviewImage.input>) {
      return withReview(agentId, false, (db) => {
        const row = db
          .prepare(
            side === "before"
              ? "SELECT before AS uri FROM reviews WHERE id=?"
              : "SELECT after AS uri FROM reviews WHERE id=?",
          )
          .get(id);
        if (!row) throw Error("Saved review unavailable in this chat.");
        return { uri: String(row.uri) };
      });
    },
    decide({
      agentId,
      id,
      decision,
      revision,
    }: z.infer<typeof decideReview.input>) {
      return withReview(agentId, true, (db) => {
        db.exec("BEGIN IMMEDIATE");
        try {
          const { changes } = db
            .prepare(
              "UPDATE reviews SET revision=revision+1, verdict=?, reason=? WHERE id=? AND revision=?",
            )
            .run(decision.verdict, decision.reason, id, revision);
          if (!changes)
            throw Error(
              "The review changed. Refresh before recording your decision.",
            );
          db.prepare(
            "INSERT INTO decisions (id,revision,at,verdict,reason) VALUES (?,?,?,?,?)",
          ).run(
            id,
            revision + 1,
            new Date().toISOString(),
            decision.verdict,
            decision.reason,
          );
          const result = summary(
            db.prepare(`SELECT ${columns} FROM reviews WHERE id=?`).get(id)!,
          );
          db.exec("COMMIT");
          return result;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      });
    },
    history({ agentId, id }: z.infer<typeof decisionHistory.input>) {
      return withReview(agentId, false, (db) =>
        decisionHistory.output.parse(
          db
            .prepare(
              "SELECT revision, at, verdict, reason FROM decisions WHERE id=? ORDER BY revision DESC",
            )
            .all(id),
        ),
      );
    },
  };
}

async function checkChat(
  id: string,
  ctx: PluginHandlerContext,
  write: boolean,
) {
  const agent = (await ctx.paseo.agents.ref(id).refresh())?.agent;
  if (agent?.id !== id || (write && agent.archivedAt))
    throw Error("This chat is unavailable for review.");
}

export function registerDesignReviews(server: PluginServerContext) {
  const store = () => designReviews(paseoHome());
  server.handle(reviewCapture, async (i, ctx) => {
    await checkChat(i.agentId, ctx, false);
    return fingerprintImage(await loadComparisonImage(i));
  });
  server.handle(listReviews, async (i, ctx) => {
    await checkChat(i.agentId, ctx, false);
    return store().list(i);
  });
  server.handle(reviewImage, async (i, ctx) => {
    await checkChat(i.agentId, ctx, false);
    return store().image(i);
  });
  server.handle(decisionHistory, async (i, ctx) => {
    await checkChat(i.agentId, ctx, false);
    return store().history(i);
  });
  server.handle(saveReview, async (i, ctx) => {
    await checkChat(i.agentId, ctx, true);
    return store().save(i);
  });
  server.handle(decideReview, async (i, ctx) => {
    await checkChat(i.agentId, ctx, true);
    return store().decide(i);
  });
}
