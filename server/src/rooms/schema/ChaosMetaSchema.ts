import { Schema, type } from "@colyseus/schema";

export class ChaosMetaSchema extends Schema {
  @type("string") roomCode: string = "";
  @type("string") status: string = "waiting";
  @type("string") biome: string = "ancient_catacombs";
  @type("number") wave: number = 0;
  @type("string") wavePhase: string = "preparing";
  @type("string") waveEvent: string = "normal";
  @type("boolean") bossActive: boolean = false;
  @type("number") intermissionTimerMs: number = 0;
  @type("number") enemiesRemaining: number = 0;
}
