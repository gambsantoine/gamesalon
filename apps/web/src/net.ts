import { useSyncExternalStore } from "react";
import type { ClientMessage, RoomView, ServerMessage } from "@canape/core";

/** localStorage protégé (navigation privée, stockage désactivé) avec repli en mémoire. */
const mem = new Map<string, string>();
export const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return mem.get(k) ?? null; } },
  set(k: string, v: string) { mem.set(k, v); try { localStorage.setItem(k, v); } catch { /* stockage indisponible : repli mémoire */ } },
  remove(k: string) { mem.delete(k); try { localStorage.removeItem(k); } catch { /* idem */ } },
};

/** Identité de l'appareil : id public + secret gardé en local (ROOM-03). */
export function device() {
  let id = store.get("deviceId");
  let secret = store.get("deviceSecret");
  if (!id || !secret) {
    const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    id = rnd(); secret = rnd();
    store.set("deviceId", id); store.set("deviceSecret", secret);
  }
  return { deviceId: id, secret };
}
export function forgetDevice() {
  store.remove("deviceId"); store.remove("deviceSecret"); store.remove("profile");
}

export interface NetState {
  status: "connecting" | "open" | "closed";
  view: RoomView | null;
  error: { code: string; message: string } | null;
  /** Code d'association à 6 chiffres affiché par la TV tant qu'elle n'a pas de room (ENTRY-11). */
  pairing: { code: string; expiresAt: number } | null;
}

class Connection {
  private state: NetState = { status: "connecting", view: null, error: null, pairing: null };
  private listeners = new Set<() => void>();
  private ws: WebSocket | null = null;
  private hello: ClientMessage | null = null;
  private attempt = 0;
  private offsets: number[] = [];
  private offset = 0;
  private timers: ReturnType<typeof setInterval>[] = [];
  private stopped = true;
  /** Mode simulé (/dev/screen) : aucune connexion, vue injectée, horloge figée. */
  private mocked = false;
  private frozen: number | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private emojiListeners = new Set<(e: { id: string; playerId: string; emoji: string }) => void>();

  onEmoji(cb: (e: { id: string; playerId: string; emoji: string }) => void) { this.emojiListeners.add(cb); return () => { this.emojiListeners.delete(cb); }; }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => this.listeners.delete(l); };
  getSnapshot = () => this.state;
  private set(p: Partial<NetState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((l) => l()); }

  /** Heure serveur estimée (NET-01) : sert aux comptes à rebours. */
  serverNow() { return this.frozen ?? Date.now() + this.offset; }
  /** Vrai en mode simulé : les minuteurs restent figés à leur valeur. */
  isFrozen() { return this.frozen !== null; }
  /** Outil de développement : remplace l'état de la connexion par des données simulées (aucun WebSocket ouvert). */
  mock(p: Partial<NetState>, frozenNow: number | null = Date.now()) {
    this.mocked = true; this.stopped = true; this.frozen = frozenNow;
    this.set({ status: "open", ...p });
  }

  start(hello: ClientMessage) {
    if (this.mocked) return;
    this.hello = hello; this.stopped = false;
    if (!this.ws) this.open();
    else if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(hello));
  }
  stop() {
    if (this.mocked) return;
    this.stopped = true;
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    this.timers.forEach(clearInterval); this.timers = [];
    const old = this.ws; this.ws = null; old?.close(); this.set({ view: null, error: null, pairing: null });
  }
  send(m: ClientMessage) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  clearError() { this.set({ error: null }); }

  private open() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0; this.set({ status: "open" });
      if (this.hello) ws.send(JSON.stringify(this.hello)); // récupère la dernière vue (NET-02)
      this.offsets = [];
      for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 150);
      this.timers.push(setInterval(() => { this.offsets = []; for (let i = 0; i < 5; i++) setTimeout(() => this.ping(), i * 150); }, 30_000));
      this.timers.push(setInterval(() => this.ping(), 10_000));
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      const m = JSON.parse(ev.data) as ServerMessage;
      if (m.t === "view") this.set({ view: m.view, error: null, pairing: null });
      else if (m.t === "emoji") this.emojiListeners.forEach((cb) => cb(m))
      else if (m.t === "pairing") this.set({ pairing: { code: m.code, expiresAt: m.expiresAt } });
      else if (m.t === "welcome") this.hello = { t: "resume", ...device() }; // une reconnexion reprend la room, sans rejouer un code périmé
      else if (m.t === "error") this.set(m.code === "room_closed" || m.code === "kicked" ? { view: null, error: { code: m.code, message: m.message } } : { error: { code: m.code, message: m.message } });
      else if (m.t === "sync.pong") {
        const now = Date.now();
        this.offsets.push(m.serverTime + (now - m.clientTime) / 2 - now);
        const s = [...this.offsets].sort((a, b) => a - b);
        this.offset = s[Math.floor(s.length / 2)] ?? 0;
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.timers.forEach(clearInterval); this.timers = [];
      this.ws = null; this.set({ status: "closed" });
      if (this.stopped) return;
      const delay = Math.min(10_000, 500 * 2 ** this.attempt++);
      this.retry = setTimeout(() => { this.retry = null; if (!this.stopped && !this.ws) this.open(); }, delay);
    };
  }
  private ping() { this.send({ t: "sync.ping", clientTime: Date.now() }); }
}

export const conn = new Connection();
export const useNet = () => useSyncExternalStore(conn.subscribe, conn.getSnapshot);

/** Envoie un message isolé sur une connexion éphémère (ex. « oublier cet appareil »). */
export function sendOnce(m: ClientMessage): Promise<void> {
  return new Promise((resolve) => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    const done = () => { try { ws.close(); } catch { /* déjà fermée */ } resolve(); };
    ws.onopen = () => { ws.send(JSON.stringify(m)); setTimeout(done, 400); };
    ws.onerror = done;
    setTimeout(done, 3000);
  });
}
