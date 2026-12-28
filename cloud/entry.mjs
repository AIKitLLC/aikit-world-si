import { DurableObject } from "cloudflare:workers";
import WORLD_WASM_MODULE from "../site/aikit-world-si.wasm";
import { handleWorldRequest, persistCaseStudyToR2, verifyColdStartReplayFromR2 } from "./aliendb_r2_runtime.mjs";

/**
 * Per-episode single-writer coordinator fencing AlienDB ADBW generation & WAL commits onto Cloudflare R2.
 * Follows Durable Objects best practices: per-entity deterministic getByName("<series>:<episode>"),
 * SQLite fence ledger initialized once in constructor via blockConcurrencyWhile(), and RPC methods.
 */
export class EpisodeAlienDbCoordinator extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS aliendb_r2_fence (
          episode_key TEXT PRIMARY KEY,
          generation INTEGER NOT NULL,
          head_lsn INTEGER NOT NULL,
          manifest_key TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
    });
  }

  async generateAndPersistCaseStudy() {
    const persisted = await persistCaseStudyToR2(WORLD_WASM_MODULE, this.env.ALIENDB_R2);
    const rep = persisted.report;
    this.ctx.storage.sql.exec(
      `INSERT INTO aliendb_r2_fence (episode_key, generation, head_lsn, manifest_key, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(episode_key) DO UPDATE SET
         generation = excluded.generation,
         head_lsn = excluded.head_lsn,
         manifest_key = excluded.manifest_key,
         updated_at = excluded.updated_at`,
      "cyber-lotus:ep01",
      2,
      rep.head_lsn,
      persisted.written[0].key,
      new Date().toISOString()
    );
    return persisted;
  }

  async verifyFromR2(seriesSlug = "cyber-lotus", episodeId = "ep01") {
    return verifyColdStartReplayFromR2(WORLD_WASM_MODULE, this.env.ALIENDB_R2, seriesSlug, episodeId);
  }
}

export default {
  async fetch(request, env, ctx) {
    return handleWorldRequest(request, env, ctx, WORLD_WASM_MODULE);
  }
};
