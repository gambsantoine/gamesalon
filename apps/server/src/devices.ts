import { createRequire } from "node:module";
import type { DatabaseSync as DB } from "node:sqlite";
import { createHash, timingSafeEqual } from "node:crypto";

export const RETENTION_MS = 365 * 24 * 3600 * 1000;

// Chargé via require : Vite ne connaît pas encore node:sqlite comme module natif.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
const hash = (s: string) => createHash("sha256").update(s).digest();

export interface DeviceRow { deviceId: string; pseudo: string | null; avatar: string | null; roomId: string | null }

/** Registre des appareils : seule l'empreinte du secret est stockée (ROOM-03). */
export class Devices {
  private db: DB;
  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
    this.db.exec(`CREATE TABLE IF NOT EXISTS devices (
      deviceId TEXT PRIMARY KEY, secretHash BLOB NOT NULL, pseudo TEXT, avatar TEXT,
      roomId TEXT, lastVisit INTEGER NOT NULL)`);
    this.db.exec("CREATE TABLE IF NOT EXISTS rooms (roomId TEXT PRIMARY KEY, json TEXT NOT NULL)");
  }

  /** Enregistre l'appareil au premier passage ; false si le secret ne correspond pas. */
  authenticate(deviceId: string, secret: string, now = Date.now()): boolean {
    const row = this.db.prepare("SELECT secretHash FROM devices WHERE deviceId = ?").get(deviceId) as { secretHash: Uint8Array } | undefined;
    if (!row) {
      this.db.prepare("INSERT INTO devices (deviceId, secretHash, lastVisit) VALUES (?, ?, ?)").run(deviceId, hash(secret), now);
      return true;
    }
    const ok = timingSafeEqual(Buffer.from(row.secretHash), hash(secret));
    if (ok) this.db.prepare("UPDATE devices SET lastVisit = ? WHERE deviceId = ?").run(now, deviceId);
    return ok;
  }

  get(deviceId: string): DeviceRow | undefined {
    return this.db.prepare("SELECT deviceId, pseudo, avatar, roomId FROM devices WHERE deviceId = ?").get(deviceId) as DeviceRow | undefined;
  }

  setProfile(deviceId: string, pseudo: string, avatar: string): void {
    this.db.prepare("UPDATE devices SET pseudo = ?, avatar = ? WHERE deviceId = ?").run(pseudo, avatar, deviceId);
  }

  setRoom(deviceId: string, roomId: string | null): void {
    this.db.prepare("UPDATE devices SET roomId = ? WHERE deviceId = ?").run(roomId, deviceId);
  }

  /** ROOM-13 : les appareils sont détachés de la room mais restent connus. */
  detachRoom(roomId: string): void {
    this.db.prepare("UPDATE devices SET roomId = NULL WHERE roomId = ?").run(roomId);
  }

  forget(deviceId: string): void {
    this.db.prepare("DELETE FROM devices WHERE deviceId = ?").run(deviceId);
  }

  /** ROOM-20 : suppression après 12 mois sans visite. */
  purgeStale(now = Date.now()): number {
    return Number(this.db.prepare("DELETE FROM devices WHERE lastVisit < ?").run(now - RETENTION_MS).changes);
  }

  // ---- Instantanés de rooms (reprise après redémarrage, OPS-01) ----
  saveRoom(roomId: string, json: string): void {
    this.db.prepare("INSERT INTO rooms (roomId, json) VALUES (?, ?) ON CONFLICT(roomId) DO UPDATE SET json = excluded.json").run(roomId, json);
  }
  deleteRoom(roomId: string): void {
    this.db.prepare("DELETE FROM rooms WHERE roomId = ?").run(roomId);
  }
  loadRooms(): string[] {
    return (this.db.prepare("SELECT json FROM rooms").all() as { json: string }[]).map((r) => r.json);
  }
}
