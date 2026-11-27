import {
  DUNGEON_HEIGHT,
  DUNGEON_WALL_BLOCKS,
  DUNGEON_WIDTH,
  DungeonPropState,
} from "../types";

export interface MatterVector {
  x: number;
  y: number;
}

export interface MatterBody {
  position: MatterVector;
}

export interface MatterWorld {
  bodies: MatterBody[];
}

export interface MatterEngineInstance {
  world: MatterWorld;
}

export interface MatterBodyOptions {
  isStatic?: boolean;
  restitution?: number;
  friction?: number;
  frictionAir?: number;
  frictionStatic?: number;
  inertia?: number;
  label?: string;
  collisionFilter?: {
    category?: number;
    mask?: number;
  };
}

export interface MatterModuleLike<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TBody extends MatterBody = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TWorld = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  TEngine extends { world: TWorld } = any
> {
  Engine: {
    create(options?: {
      gravity?: { x: number; y: number; scale?: number };
    }): TEngine;
    update(engine: TEngine, delta?: number): unknown;
  };
  World: {
    add(world: TWorld, body: TBody | TBody[]): unknown;
    remove(world: TWorld, body: TBody): unknown;
  };
  Bodies: {
    rectangle(
      x: number,
      y: number,
      width: number,
      height: number,
      options?: MatterBodyOptions
    ): TBody;
    circle(
      x: number,
      y: number,
      radius: number,
      options?: MatterBodyOptions
    ): TBody;
  };
  Body: {
    setVelocity(body: TBody, velocity: MatterVector): unknown;
    setPosition(body: TBody, position: MatterVector): unknown;
  };
}

const CAT_WALL = 0x0001;
const CAT_PLAYER = 0x0002;
const CAT_ENEMY = 0x0004;

export interface BulletCollisionHit {
  hit: boolean;
  propId?: string;
  normalX: number;
  normalY: number;
}

export class PhysicsEngine {
  private M: MatterModuleLike;
  private engine: MatterEngineInstance;
  private world: MatterWorld;
  private playerBodies = new Map<string, MatterBody>();
  private enemyBodies = new Map<string, MatterBody>();
  private propBodies = new Map<string, MatterBody>();

  constructor(matterModule: MatterModuleLike) {
    this.M = matterModule;
    this.engine = this.M.Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
    });
    this.world = this.engine.world;
    this.createDungeonWalls();
  }

  private createDungeonWalls(): void {
    const opts: MatterBodyOptions = {
      isStatic: true,
      restitution: 0.15,
      friction: 0,
      collisionFilter: {
        category: CAT_WALL,
        mask: CAT_PLAYER | CAT_ENEMY,
      },
    };

    const walls = DUNGEON_WALL_BLOCKS.map((b) =>
      this.M.Bodies.rectangle(
        b.x + b.width / 2,
        b.y + b.height / 2,
        b.width,
        b.height,
        opts
      )
    );

    this.M.World.add(this.world, walls);
  }

  public isSolidProp(prop: DungeonPropState): boolean {
    if (prop.used && (prop.kind === "mimic_chest" || prop.kind === "iron_chest")) {
      return prop.kind === "iron_chest"; // Opened iron chest stays as small prop; awakened mimic becomes enemy
    }
    return (
      prop.kind === "stone_pillar" ||
      prop.kind === "ancient_urn" ||
      prop.kind === "wooden_crate" ||
      prop.kind === "iron_chest" ||
      prop.kind === "mimic_chest" ||
      prop.kind === "gunpowder_barrel" ||
      prop.kind === "blood_altar" ||
      prop.kind === "weapon_forge"
    );
  }

  public syncProps(props: DungeonPropState[]): void {
    for (const body of this.propBodies.values()) {
      this.M.World.remove(this.world, body);
    }
    this.propBodies.clear();

    for (const prop of props) {
      if (!this.isSolidProp(prop)) continue;
      this.addPropBody(prop);
    }
  }

  public addPropBody(prop: DungeonPropState): void {
    if (!this.isSolidProp(prop)) return;
    const opts: MatterBodyOptions = {
      isStatic: true,
      friction: 0,
      restitution: 0.1,
      label: `prop:${prop.id}`,
      collisionFilter: {
        category: CAT_WALL,
        mask: CAT_PLAYER | CAT_ENEMY,
      },
    };

    const isCircular =
      prop.kind === "stone_pillar" ||
      prop.kind === "ancient_urn" ||
      prop.kind === "gunpowder_barrel" ||
      prop.kind === "blood_altar";

    const body = isCircular
      ? this.M.Bodies.circle(prop.x, prop.y, prop.radius, opts)
      : this.M.Bodies.rectangle(prop.x, prop.y, prop.width, prop.height, opts);

    this.propBodies.set(prop.id, body);
    this.M.World.add(this.world, body);
  }

  public removePropBody(propId: string): void {
    const body = this.propBodies.get(propId);
    if (body) {
      this.M.World.remove(this.world, body);
      this.propBodies.delete(propId);
    }
  }

  public addPlayerBody(id: string, x: number, y: number, radius = 18): void {
    this.removePlayerBody(id);
    const body = this.M.Bodies.circle(x, y, radius, {
      friction: 0,
      frictionAir: 0,
      frictionStatic: 0,
      restitution: 0,
      inertia: Infinity,
      label: `player:${id}`,
      collisionFilter: {
        category: CAT_PLAYER,
        mask: CAT_WALL,
      },
    });
    this.playerBodies.set(id, body);
    this.M.World.add(this.world, body);
  }

  public removePlayerBody(id: string): void {
    const body = this.playerBodies.get(id);
    if (body) {
      this.M.World.remove(this.world, body);
      this.playerBodies.delete(id);
    }
  }

  public setPlayerVelocity(id: string, vx: number, vy: number): void {
    const body = this.playerBodies.get(id);
    if (!body) return;
    this.M.Body.setVelocity(body, { x: vx, y: vy });
  }

  public setPlayerPosition(id: string, x: number, y: number): void {
    const body = this.playerBodies.get(id);
    if (!body) return;
    this.M.Body.setPosition(body, {
      x: this.clampX(x, 18),
      y: this.clampY(y, 18),
    });
  }

  public getPlayerPosition(id: string): { x: number; y: number } | null {
    const body = this.playerBodies.get(id);
    if (!body) return null;
    return {
      x: this.clampX(body.position.x, 18),
      y: this.clampY(body.position.y, 18),
    };
  }

  public addEnemyBody(id: string, x: number, y: number, radius: number): void {
    this.removeEnemyBody(id);
    const body = this.M.Bodies.circle(x, y, radius, {
      friction: 0,
      frictionAir: 0,
      frictionStatic: 0,
      restitution: 0.15,
      inertia: Infinity,
      label: `enemy:${id}`,
      collisionFilter: {
        category: CAT_ENEMY,
        mask: CAT_WALL | CAT_ENEMY,
      },
    });
    this.enemyBodies.set(id, body);
    this.M.World.add(this.world, body);
  }

  public removeEnemyBody(id: string): void {
    const body = this.enemyBodies.get(id);
    if (body) {
      this.M.World.remove(this.world, body);
      this.enemyBodies.delete(id);
    }
  }

  public setEnemyVelocity(id: string, vx: number, vy: number): void {
    const body = this.enemyBodies.get(id);
    if (!body) return;
    this.M.Body.setVelocity(body, { x: vx, y: vy });
  }

  public nudgeEnemy(id: string, dx: number, dy: number, radius = 18): void {
    const body = this.enemyBodies.get(id);
    if (!body) return;
    const nx = this.clampX(body.position.x + dx, radius);
    const ny = this.clampY(body.position.y + dy, radius);
    if (!this.isInsideWallBlock(nx, ny, radius)) {
      this.M.Body.setPosition(body, { x: nx, y: ny });
    }
  }

  public getEnemyPosition(id: string, radius = 18): { x: number; y: number } | null {
    const body = this.enemyBodies.get(id);
    if (!body) return null;
    return {
      x: this.clampX(body.position.x, radius),
      y: this.clampY(body.position.y, radius),
    };
  }

  public step(dtMs: number): void {
    const clamped = Math.min(dtMs, 50);
    const substeps = Math.max(1, Math.ceil(clamped / 16.666));
    const subDt = clamped / substeps;
    for (let i = 0; i < substeps; i++) {
      this.M.Engine.update(this.engine, subDt);
    }
  }

  public isInsideWallBlock(x: number, y: number, radius: number): boolean {
    for (const b of DUNGEON_WALL_BLOCKS) {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      if (
        Math.abs(x - cx) < b.width / 2 + radius &&
        Math.abs(y - cy) < b.height / 2 + radius
      ) {
        return true;
      }
    }
    return false;
  }

  public checkBulletWallOrProp(
    x: number,
    y: number,
    radius: number,
    props: DungeonPropState[]
  ): BulletCollisionHit {
    // 1. Check multi-room dungeon wall blocks
    for (const b of DUNGEON_WALL_BLOCKS) {
      const cx = b.x + b.width / 2;
      const cy = b.y + b.height / 2;
      const halfW = b.width / 2 + radius;
      const halfH = b.height / 2 + radius;
      const dx = x - cx;
      const dy = y - cy;
      if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
        const ox = halfW - Math.abs(dx);
        const oy = halfH - Math.abs(dy);
        if (ox < oy) {
          return { hit: true, normalX: dx >= 0 ? 1 : -1, normalY: 0 };
        }
        return { hit: true, normalX: 0, normalY: dy >= 0 ? 1 : -1 };
      }
    }

    // 2. Check solid dungeon props
    for (const prop of props) {
      if (!this.isSolidProp(prop)) continue;
      if (prop.used && prop.kind === "mimic_chest") continue;

      const isCircular =
        prop.kind === "stone_pillar" ||
        prop.kind === "ancient_urn" ||
        prop.kind === "gunpowder_barrel" ||
        prop.kind === "blood_altar";

      if (isCircular) {
        const dx = x - prop.x;
        const dy = y - prop.y;
        const sumR = prop.radius + radius;
        const dSq = dx * dx + dy * dy;
        if (dSq <= sumR * sumR) {
          const dist = Math.sqrt(dSq) || 1;
          return {
            hit: true,
            propId: prop.id,
            normalX: dx / dist,
            normalY: dy / dist,
          };
        }
      } else {
        const halfW = prop.width / 2 + radius;
        const halfH = prop.height / 2 + radius;
        const dx = x - prop.x;
        const dy = y - prop.y;
        if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
          const ox = halfW - Math.abs(dx);
          const oy = halfH - Math.abs(dy);
          if (ox < oy) {
            return {
              hit: true,
              propId: prop.id,
              normalX: dx >= 0 ? 1 : -1,
              normalY: 0,
            };
          }
          return {
            hit: true,
            propId: prop.id,
            normalX: 0,
            normalY: dy >= 0 ? 1 : -1,
          };
        }
      }
    }

    return { hit: false, normalX: 0, normalY: 0 };
  }

  /**
   * Computes a smart corridor waypoint so hordes navigate smoothly between
   * the 4 outer wings and the Central Sanctuary without snagging on doorways.
   */
  public computeDungeonWaypoint(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number
  ): { x: number; y: number } {
    const getZoneTag = (px: number, py: number) => {
      if (py < 620) return "north";
      if (py > 1180) return "south";
      if (px < 820) return "west";
      if (px > 1580) return "east";
      return "center";
    };

    const src = getZoneTag(fromX, fromY);
    const dst = getZoneTag(toX, toY);
    if (src === dst) return { x: toX, y: toY };

    // Step 1: Exit outer wing into Central Sanctuary via corridor centerline
    if (src === "north") return { x: 1200, y: 650 };
    if (src === "south") return { x: 1200, y: 1150 };
    if (src === "west") return { x: 850, y: 900 };
    if (src === "east") return { x: 1550, y: 900 };

    // Step 2: From Central Sanctuary, enter target outer wing doorway
    if (dst === "north") return { x: 1200, y: 410 };
    if (dst === "south") return { x: 1200, y: 1390 };
    if (dst === "west") return { x: 590, y: 900 };
    if (dst === "east") return { x: 1810, y: 900 };

    return { x: toX, y: toY };
  }

  public clampX(x: number, radius = 18): number {
    return Math.max(82 + radius, Math.min(DUNGEON_WIDTH - 82 - radius, x));
  }

  public clampY(y: number, radius = 18): number {
    return Math.max(82 + radius, Math.min(DUNGEON_HEIGHT - 82 - radius, y));
  }
}
