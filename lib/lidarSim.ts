/**
 * A small street simulation scanned by a real (raycast) spinning lidar.
 *
 * Axes: x is lateral, y is up, and traffic in the ego lane drives toward -z.
 * Every object is a vertical extrusion (box or cylinder), so each azimuth only
 * needs one 2D intersection per object. All beams in that column reuse it.
 */

const LANE_X = 1.75;
const SENSOR_HEIGHT = 2.05;
const CURB_X = 6;
const CHUNK = 40;
const MAX_RANGE = 75;
const AHEAD = 120;
const BEHIND = 45;
const SPIN_HZ = 8;
const CAR = { halfWidth: 0.95, halfLength: 2.25 };

/** Point classes, shared with the shader in LidarScene. */
export const CLS = { ground: 0, marking: 1, structure: 2, foliage: 3, car: 4, human: 5 } as const;

type Prim = {
  x: number;
  z: number;
  /** Cylinder radius, or 0 for an axis-aligned box. */
  r: number;
  hx: number;
  hz: number;
  y0: number;
  y1: number;
  cls: number;
};

export type Car = { x: number; z: number; dir: 1 | -1; v: number; cruise: number; hits: number; lastSeen: number };

export type Ped = {
  x: number;
  z: number;
  /** Direction of travel along the sidewalk, or across the road while crossing. */
  dir: 1 | -1;
  speed: number;
  phase: number;
  state: "walk" | "wait" | "cross";
  guest: boolean;
  hits: number;
  lastSeen: number;
};

type Chunk = { prims: Prim[]; crosswalk: number | null };

function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const box = (x: number, z: number, hx: number, hz: number, y0: number, y1: number, cls: number): Prim => ({ x, z, r: 0, hx, hz, y0, y1, cls });
const cyl = (x: number, z: number, r: number, y0: number, y1: number, cls: number): Prim => ({ x, z, r, hx: r, hz: r, y0, y1, cls });

/** Height of a sedan along its length: [from, to, top], measured forward from the middle. */
const CAR_PROFILE = [
  [-2.25, -1.75, 1.0],
  [-1.75, -1.35, 1.15],
  [-1.35, -0.95, 1.32],
  [-0.95, 0.15, 1.46],
  [0.15, 0.5, 1.3],
  [0.5, 0.85, 1.08],
  [0.85, 1.6, 0.9],
  [1.6, 2.25, 0.76],
];

function pushCar(out: Prim[], x: number, z: number, dir: number) {
  for (const [from, to, top] of CAR_PROFILE) {
    const center = z + (dir * (from + to)) / 2;
    const half = (to - from) / 2;
    out.push(box(x, center, CAR.halfWidth, half, 0.25, Math.min(top, 0.95), CLS.car));
    if (top > 1) out.push(box(x, center, CAR.halfWidth * 0.82, half, 0.95, top, CLS.car));
  }
}

export class LidarSim {
  readonly capacity: number;
  /** x, y, z, class */
  readonly points: Float32Array;
  /** Simulation time at which each point was measured. */
  readonly times: Float32Array;
  /** Next slot to write, and how many points the last step wrote. */
  head = 0;
  written = 0;

  time = 0;
  pointsPerSecond = 0;
  ego: Car = { x: LANE_X, z: 0, dir: -1, v: 8, cruise: 9, hits: 0, lastSeen: -1e3 };
  yielding = false;
  cars: Car[] = [];
  peds: Ped[] = [];

  private readonly columns: number;
  private readonly slopes: Float32Array;
  private readonly chunks = new Map<number, Chunk>();
  private readonly random: () => number;
  private column = 0;
  private columnDebt = 0;

  constructor({ columns = 640, beams = 40, capacity = 180_000, seed = 24 } = {}) {
    this.columns = columns;
    this.capacity = capacity;
    this.points = new Float32Array(capacity * 4);
    this.times = new Float32Array(capacity).fill(-1e3);
    this.random = rng(seed);

    // Like real sensors, pack beams more tightly around the horizon.
    this.slopes = new Float32Array(beams);
    for (let i = 0; i < beams; i++) {
      const u = (i / (beams - 1)) * 2 - 1;
      const degrees = u < 0 ? -28 * Math.pow(-u, 1.6) : 24 * Math.pow(u, 1.3);
      this.slopes[i] = Math.tan((degrees * Math.PI) / 180);
    }

    this.cars.push({ x: LANE_X, z: -32, dir: -1, v: 8, cruise: 7.6, hits: 0, lastSeen: -1e3 });
    for (let i = 0; i < 4; i++) {
      this.cars.push({ x: -LANE_X, z: -18 - i * 32, dir: 1, v: 8, cruise: 7.5 + this.random() * 1.5, hits: 0, lastSeen: -1e3 });
    }
    for (let i = 0; i < 12; i++) this.peds.push(this.makeWalker(-AHEAD + this.random() * (AHEAD + BEHIND)));
    this.updateChunks();
  }

  /** Puts a person on the curb nearest to (x, z). They cross once it is safe. */
  addHuman(x: number, z: number) {
    const side = x < 0 ? -1 : 1;
    const ped: Ped = {
      x: side * (CURB_X + 0.4),
      z: this.clearOfParkedCars(z),
      dir: side < 0 ? 1 : -1,
      speed: 1.3 + this.random() * 0.4,
      phase: this.random() * 6,
      state: "wait",
      guest: true,
      hits: 0,
      lastSeen: -1e3,
    };
    const guests = this.peds.filter((p) => p.guest);
    if (guests.length >= 12) this.peds.splice(this.peds.indexOf(guests[0]), 1);
    this.peds.push(ped);
  }

  step(dt: number) {
    this.time += dt;
    this.updateChunks();
    this.moveCars(dt);
    this.movePeds(dt);
    this.scan(dt);
  }

  private makeWalker(z: number): Ped {
    const side = this.random() < 0.5 ? -1 : 1;
    return {
      x: side * (7.6 + this.random() * 1.6),
      z,
      dir: this.random() < 0.5 ? -1 : 1,
      speed: 1 + this.random() * 0.6,
      phase: this.random() * 6,
      state: "walk",
      guest: false,
      hits: 0,
      lastSeen: -1e3,
    };
  }

  private updateChunks() {
    const first = Math.floor((this.ego.z - AHEAD) / CHUNK);
    const last = Math.floor((this.ego.z + BEHIND) / CHUNK);
    for (const key of this.chunks.keys()) if (key < first || key > last) this.chunks.delete(key);
    for (let i = first; i <= last; i++) {
      if (this.chunks.has(i)) continue;
      const chunk = this.buildChunk(i);
      this.chunks.set(i, chunk);
      // People are already waiting at crosswalks when the car gets there.
      if (chunk.crosswalk !== null && i < -1) {
        const count = 1 + Math.floor(this.random() * 3);
        for (let n = 0; n < count; n++) {
          this.addHuman(this.random() < 0.5 ? -1 : 1, chunk.crosswalk - 1 + n);
          this.peds[this.peds.length - 1].guest = false;
        }
      }
    }
  }

  private buildChunk(index: number): Chunk {
    const r = rng(index * 7919 + 17);
    const z0 = index * CHUNK;
    const prims: Prim[] = [];
    const crosswalk = index % 2 === 0 ? z0 + CHUNK / 2 : null;

    for (const side of [-1, 1]) {
      for (let z = z0; z < z0 + CHUNK - 4; ) {
        const length = Math.min(8 + r() * 9, z0 + CHUNK - z);
        const depth = 3 + r() * 3;
        const setback = 10.6 + r() * 1.6;
        prims.push(box(side * (setback + depth), z + length / 2, depth, length / 2 - 0.3, 0, 5 + r() * 9, CLS.structure));
        // Doorway canopy, so facades are not flat walls.
        if (r() < 0.6) prims.push(box(side * (setback - 0.6), z + length / 2, 0.6, 1.3, 2.7, 2.95, CLS.structure));
        z += length + (r() < 0.25 ? 3 : 0);
      }
      for (let z = z0 + 5; z < z0 + CHUNK; z += 10) {
        if (crosswalk !== null && Math.abs(z - crosswalk) < 4) continue;
        if (r() < 0.65) {
          const top = 4.2 + r() * 1.4;
          prims.push(cyl(side * 6.8, z, 0.14, 0, 2.6, CLS.foliage));
          prims.push(cyl(side * 6.8, z, 1.0, 2.5, 3.1, CLS.foliage));
          prims.push(cyl(side * 6.8, z, 1.45, 3.1, top, CLS.foliage));
          prims.push(cyl(side * 6.8, z, 0.8, top, top + 0.7, CLS.foliage));
        } else {
          prims.push(cyl(side * 6.5, z, 0.09, 0, 6.5, CLS.structure));
          prims.push(box(side * 5.7, z, 0.8, 0.08, 6.4, 6.55, CLS.structure));
        }
      }
      for (let z = z0 + 3.5; z < z0 + CHUNK - 2; z += 6.2) {
        if (crosswalk !== null && Math.abs(z - crosswalk) < 6) continue;
        if (r() < 0.5) pushCar(prims, side * 4.75, z, -side);
      }
    }
    return { prims, crosswalk };
  }

  private clearOfParkedCars(z: number) {
    const blocked = (at: number) => {
      for (const { prims } of this.chunks.values())
        for (const p of prims) if (p.cls === CLS.car && Math.abs(p.z - at) < p.hz + 0.5) return true;
      return false;
    };
    for (let d = 0; d < 20; d += 0.5) {
      if (!blocked(z - d)) return z - d;
      if (!blocked(z + d)) return z + d;
    }
    return z;
  }

  /** Is this person in the car's lane, or about to step into it? */
  private inPath(car: Car, ped: Ped) {
    if (ped.state === "walk") return false;
    if (ped.state === "wait") return true;
    return (car.x - ped.x) * ped.dir > -(CAR.halfWidth + 0.7);
  }

  private moveCars(dt: number) {
    const all = [this.ego, ...this.cars];
    const accel = all.map((car) => {
      let gap = Infinity;
      let leadSpeed = 0;
      let forHuman = false;
      for (const other of all) {
        if (other === car || other.dir !== car.dir) continue;
        const d = (other.z - car.z) * car.dir - CAR.halfLength * 2;
        if (d > -CAR.halfLength && d < gap) {
          gap = d;
          leadSpeed = other.v;
        }
      }
      for (const ped of this.peds) {
        if (!this.inPath(car, ped)) continue;
        const d = (ped.z - car.z) * car.dir - CAR.halfLength - 2;
        // Too close to stop comfortably: carry on, and they will wait.
        if (d < 0 || (ped.state === "wait" && d < (car.v * car.v) / 5)) continue;
        if (d < gap) {
          gap = d;
          leadSpeed = 0;
          forHuman = true;
        }
      }
      if (car === this.ego) this.yielding = forHuman && gap < 28;

      // Intelligent Driver Model (Treiber et al., 2000).
      const desired = 2 + Math.max(0, car.v * 1.2 + (car.v * (car.v - leadSpeed)) / (2 * Math.sqrt(1.8 * 2.5)));
      const interaction = gap === Infinity ? 0 : (desired / Math.max(gap, 0.1)) ** 2;
      return Math.max(-8, 1.8 * (1 - (car.v / car.cruise) ** 4 - interaction));
    });

    all.forEach((car, i) => {
      car.v = Math.max(0, car.v + accel[i] * dt);
      car.z += car.dir * car.v * dt;
    });

    for (const car of this.cars) {
      if (car.dir === 1 && car.z > this.ego.z + BEHIND) {
        const furthest = Math.min(...this.cars.filter((c) => c.dir === 1).map((c) => c.z));
        car.z = Math.min(this.ego.z - AHEAD, furthest - 14 - this.random() * 30);
        car.v = car.cruise;
      }
    }
  }

  private movePeds(dt: number) {
    const all = [this.ego, ...this.cars];
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const ped = this.peds[i];
      if (ped.state === "wait") {
        const safe = all.every((car) => {
          const d = (ped.z - car.z) * car.dir - CAR.halfLength;
          if (d < -CAR.halfLength * 2 - 1) return true;
          return d > 1.2 && d > (car.v * car.v) / 5 + 2;
        });
        // Nobody crosses long before the car is near enough to notice.
        if (safe && (ped.guest || ped.z > this.ego.z - 42)) ped.state = "cross";
      } else if (ped.state === "cross") {
        ped.phase += dt * ped.speed * 4.2;
        ped.x += ped.dir * ped.speed * dt;
        if (ped.x * ped.dir > 8) {
          ped.state = "walk";
          ped.dir = this.random() < 0.5 ? -1 : 1;
        }
      } else {
        ped.phase += dt * ped.speed * 4.2;
        ped.z += ped.dir * ped.speed * dt;
      }

      const ahead = this.ego.z - ped.z;
      if (ahead < -BEHIND || ahead > AHEAD + 20) {
        const walkers = this.peds.filter((p) => p.state === "walk").length;
        if (ped.state === "walk" && !ped.guest && walkers <= 12) {
          this.peds[i] = this.makeWalker(this.ego.z - AHEAD + this.random() * 20);
        } else {
          this.peds.splice(i, 1);
        }
      }
    }
  }

  private scan(dt: number) {
    const prims: Prim[] = [];
    const owners: (Car | Ped | null)[] = [];
    const { x: ox, z: oz } = this.ego;
    const claim = (owner: Car | Ped | null) => {
      while (owners.length < prims.length) owners.push(owner);
    };

    for (const chunk of this.chunks.values()) for (const p of chunk.prims) if (Math.abs(p.z - oz) < MAX_RANGE) prims.push(p);
    claim(null);
    for (const car of this.cars) {
      if (Math.abs(car.z - oz) > MAX_RANGE) continue;
      pushCar(prims, car.x, car.z, car.dir);
      claim(car);
    }
    for (const ped of this.peds) {
      if (Math.abs(ped.z - oz) > MAX_RANGE) continue;
      const swing = ped.state === "wait" ? 0 : Math.sin(ped.phase) * 0.24;
      const along = ped.state === "walk" ? 0 : 1;
      const limb = (offset: number, stride: number, r: number, y0: number, y1: number) =>
        prims.push(cyl(ped.x + (along ? stride : offset), ped.z + (along ? offset : stride), r, y0, y1, CLS.human));
      limb(0.11, swing, 0.085, 0, 0.85);
      limb(-0.11, -swing, 0.085, 0, 0.85);
      limb(0, 0, 0.21, 0.85, 1.45);
      limb(0.27, -swing * 0.8, 0.06, 0.8, 1.4);
      limb(-0.27, swing * 0.8, 0.06, 0.8, 1.4);
      limb(0, 0, 0.12, 1.5, 1.76);
      claim(ped);
    }

    this.columnDebt += dt * SPIN_HZ * this.columns;
    const count = Math.floor(this.columnDebt);
    this.columnDebt -= count;
    this.written = 0;

    const near = new Float32Array(prims.length);
    const far = new Float32Array(prims.length);
    const candidates: number[] = [];

    for (let c = 0; c < count; c++) {
      this.column = (this.column + 1) % this.columns;
      const angle = (this.column / this.columns) * Math.PI * 2;
      const dx = Math.sin(angle);
      const dz = -Math.cos(angle);
      const measuredAt = this.time - dt * (1 - c / count);

      candidates.length = 0;
      for (let i = 0; i < prims.length; i++) {
        const p = prims[i];
        const px = p.x - ox;
        const pz = p.z - oz;
        let t0: number;
        let t1: number;
        if (p.r > 0) {
          const b = px * dx + pz * dz;
          const disc = p.r * p.r - (px * px + pz * pz - b * b);
          if (disc <= 0) continue;
          const half = Math.sqrt(disc);
          t0 = b - half;
          t1 = b + half;
        } else {
          const ix = 1 / (dx || 1e-9);
          const iz = 1 / (dz || 1e-9);
          const ax = (px - p.hx) * ix;
          const bx = (px + p.hx) * ix;
          const az = (pz - p.hz) * iz;
          const bz = (pz + p.hz) * iz;
          t0 = Math.max(Math.min(ax, bx), Math.min(az, bz));
          t1 = Math.min(Math.max(ax, bx), Math.max(az, bz));
          if (t1 < t0) continue;
        }
        if (t0 < 0.5 || t0 > MAX_RANGE) continue;
        near[i] = t0;
        far[i] = t1;
        candidates.push(i);
      }

      for (const m of this.slopes) {
        let best = m < 0 ? SENSOR_HEIGHT / -m : Infinity;
        let hit = -1;
        for (const i of candidates) {
          if (near[i] >= best) continue;
          const p = prims[i];
          const y = SENSOR_HEIGHT + m * near[i];
          let t = near[i];
          if (y > p.y1) t = m < 0 ? (p.y1 - SENSOR_HEIGHT) / m : Infinity;
          else if (y < p.y0) t = m > 0 ? (p.y0 - SENSOR_HEIGHT) / m : Infinity;
          if (t <= far[i] && t < best) {
            best = t;
            hit = i;
          }
        }
        if (best > MAX_RANGE) continue;

        const range = best + (this.random() - 0.5) * 0.05;
        const x = ox + dx * range;
        const z = oz + dz * range;
        let cls: number;
        if (hit >= 0) {
          cls = prims[hit].cls;
          const owner = owners[hit];
          if (owner) owner.hits++;
        } else {
          // The car's own body blocks the ground right beside it.
          if (Math.abs(x - ox) < CAR.halfWidth && Math.abs(z - oz) < CAR.halfLength) continue;
          cls = this.groundClass(x, z);
        }
        this.write(x, Math.max(0, SENSOR_HEIGHT + m * range), z, cls, measuredAt);
      }

      if (this.column === 0) this.finishRevolution();
    }
    this.pointsPerSecond += (this.written / Math.max(dt, 1e-3) - this.pointsPerSecond) * 0.05;
  }

  private groundClass(x: number, z: number): number {
    const ax = Math.abs(x);
    if (ax < 0.1 && ((z % 6) + 6) % 6 < 3) return CLS.marking;
    if (Math.abs(ax - 3.6) < 0.09 || Math.abs(ax - CURB_X) < 0.08) return CLS.marking;
    const crosswalk = this.chunks.get(Math.floor(z / CHUNK))?.crosswalk;
    if (crosswalk != null && ax < CURB_X && Math.abs(z - crosswalk) < 1.7 && (ax + 0.3) % 1.2 < 0.6) return CLS.marking;
    return CLS.ground;
  }

  private write(x: number, y: number, z: number, cls: number, time: number) {
    const o = this.head * 4;
    this.points[o] = x;
    this.points[o + 1] = y;
    this.points[o + 2] = z;
    this.points[o + 3] = cls;
    this.times[this.head] = time;
    this.head = (this.head + 1) % this.capacity;
    this.written++;
  }

  /** Tracked means the lidar hit it recently. A short memory stops distant boxes flickering. */
  isTracked(actor: Car | Ped) {
    return this.time - actor.lastSeen < 0.7 && Math.abs(actor.z - this.ego.z) < 50;
  }

  private finishRevolution() {
    for (const actor of [...this.cars, ...this.peds]) {
      if (actor.hits >= 3) actor.lastSeen = this.time;
      actor.hits = 0;
    }
  }
}
