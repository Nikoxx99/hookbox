import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env.ts";

/** Knows which boxes exist. There is one per installation. */
export class Directory extends DurableObject<Env> {
  ids(): string[] {
    return this.ctx.storage.kv.get<string[]>("ids") ?? [];
  }

  add(id: string) {
    this.ctx.storage.kv.put("ids", [...this.ids(), id]);
  }

  remove(id: string) {
    this.ctx.storage.kv.put(
      "ids",
      this.ids().filter((other) => other !== id),
    );
  }

  /** Counts today's temporary boxes, so a flood cannot use up the account. */
  lend(limit: number): boolean {
    const day = new Date().toISOString().slice(0, 10);
    const saved = this.ctx.storage.kv.get<{ day: string; count: number }>("lent");
    const count = saved?.day === day ? saved.count : 0;
    if (count >= limit) return false;
    this.ctx.storage.kv.put("lent", { day, count: count + 1 });
    return true;
  }
}
