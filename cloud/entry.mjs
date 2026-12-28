import { DurableObject } from "cloudflare:workers";
import WORLD_WASM_MODULE from "../site/aikit-world-si.wasm";
import {
  handleWorldRequest,
  persistCaseStudyToR2,
  syncLwwReplicaWithR2,
  verifyColdStartReplayFromR2
} from "./aliendb_r2_runtime.mjs";

/**
 * Per-episode single-writer coordinator fencing AlienDB ADBW generation & Last-Write-Wins (LWW)
 * replication across In-Memory, Browser LocalStorage, and Server Cloudflare R2.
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
          lww_write_ms INTEGER NOT NULL,
          lww_winner_tier TEXT NOT NULL,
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
      `INSERT INTO aliendb_r2_fence
         (episode_key, generation, head_lsn, lww_write_ms, lww_winner_tier, manifest_key, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(episode_key) DO UPDATE SET
         generation = excluded.generation,
         head_lsn = excluded.head_lsn,
         lww_write_ms = excluded.lww_write_ms,
         lww_winner_tier = excluded.lww_winner_tier,
         manifest_key = excluded.manifest_key,
         updated_at = excluded.updated_at`,
      "cyber-lotus:ep01",
      2,
      rep.head_lsn,
      persisted.write_ms,
      "server-r2",
      persisted.written[0].key,
      new Date().toISOString()
    );
    return persisted;
  }

  async syncLwwReplica(payload) {
    const synced = await syncLwwReplicaWithR2(WORLD_WASM_MODULE, this.env.ALIENDB_R2, payload);
    const out = synced.outcome;
    const epKey = `${payload.seriesSlug || "cyber-lotus"}:${payload.episodeId || "ep01"}`;
    this.ctx.storage.sql.exec(
      `INSERT INTO aliendb_r2_fence
         (episode_key, generation, head_lsn, lww_write_ms, lww_winner_tier, manifest_key, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(episode_key) DO UPDATE SET
         generation = excluded.generation,
         head_lsn = excluded.head_lsn,
         lww_write_ms = excluded.lww_write_ms,
         lww_winner_tier = excluded.lww_winner_tier,
         manifest_key = excluded.manifest_key,
         updated_at = excluded.updated_at`,
      epKey,
      out.generation,
      out.lsn,
      out.write_ms,
      out.winner_tier,
      `aliendb/${payload.seriesSlug || "cyber-lotus"}/${payload.episodeId || "ep01"}/MANIFEST.json`,
      new Date().toISOString()
    );
    return synced;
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
