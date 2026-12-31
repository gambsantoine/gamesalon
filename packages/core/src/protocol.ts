import { z } from "zod";

/** Réactions autorisées : liste fermée, jamais de texte libre envoyé à l'écran principal. */
export const REACTIONS = ["👏", "😂", "🔥", "❤️", "😮", "🎉", "👍", "😭"] as const;
export type Reaction = (typeof REACTIONS)[number];

export const PSEUDO_MIN = 2;
export const PSEUDO_MAX = 15;

const pseudo = z.string().trim().min(PSEUDO_MIN).max(PSEUDO_MAX);

export const clientMessage = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("join"),
    code: z.string().max(12),
    pseudo,
    avatar: z.string().max(32).default("🙂"),
    deviceId: z.string().max(64),
    secret: z.string().max(128),
  }),
  z.object({
    t: z.literal("link"),
    code: z.string().max(12),
    pseudo,
    avatar: z.string().max(32).default("🙂"),
    deviceId: z.string().max(64),
    secret: z.string().max(128),
  }),
  z.object({ t: z.literal("forget"), deviceId: z.string().max(64), secret: z.string().max(128) }),
  z.object({ t: z.literal("resume"), deviceId: z.string().max(64), secret: z.string().max(128) }),
  z.object({
    t: z.literal("create"),
    pseudo,
    avatar: z.string().max(32).default("🙂"),
    deviceId: z.string().max(64),
    secret: z.string().max(128),
    mode: z.enum(["distance", "host"]).optional(),
  }),
  z.object({
    t: z.literal("display"),
    deviceId: z.string().max(64),
    secret: z.string().max(128),
    forceNew: z.boolean().optional(),
    mode: z.enum(["salon", "host", "distance", "hybride"]).optional(),
  }),
  z.object({ t: z.literal("host.claim") }),
  z.object({ t: z.literal("host.transfer"), to: z.string().max(64) }),
  z.object({ t: z.literal("host.select"), game: z.string().max(32) }),
  /** L'hôte ouvre/ferme son assistant de choix : l'écran principal affiche la même étape. `step: null` = fermé. */
  z.object({
    t: z.literal("host.choosing"), step: z.enum(["game", "theme", "settings"]).nullable(), theme: z.string().max(64).optional(),
    game: z.string().max(32).optional(), q: z.string().max(40).optional(), more: z.string().max(64).optional(),
    opts: z.record(z.string().max(24), z.union([z.string().max(40), z.number(), z.boolean()])).refine((o) => Object.keys(o).length <= 12).optional(),
  }),
  /** Le joueur change son pseudo et son avatar (lobby seulement). */
  z.object({ t: z.literal("profile"), pseudo, avatar: z.string().max(32) }),
  /** Question proposée au lobby pour « Le Grand Vote » (anonyme, limitée par joueur). */
  z.object({ t: z.literal("suggest"), text: z.string().max(200) }),
  z.object({ t: z.literal("emoji"), emoji: z.enum(REACTIONS) }),
  z.object({ t: z.literal("host.start"), game: z.string().max(32), options: z.unknown().optional() }),
  z.object({ t: z.literal("host.cmd"), name: z.string().max(32), data: z.unknown().optional() }),
  z.object({ t: z.literal("host.lobby") }),
  z.object({ t: z.literal("host.kick"), playerId: z.string().max(64) }),
  z.object({ t: z.literal("host.lock"), locked: z.boolean() }),
  z.object({ t: z.literal("host.attach"), from: z.string().max(64), to: z.string().max(64) }),
  /** Outil de test (SALON_DEV_TOOLS) : l'hôte ajoute des joueurs fictifs qui jouent seuls. */
  z.object({ t: z.literal("dev.bots"), n: z.number().int().min(1).max(24) }),
  z.object({ t: z.literal("play.act"), name: z.string().max(32), data: z.unknown().optional() }),
  z.object({ t: z.literal("sync.ping"), clientTime: z.number() }),
  z.object({ t: z.literal("leave") }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export type ErrorCode =
  | "bad_message" | "forbidden" | "room_not_found" | "room_locked" | "room_full"
  | "room_closed" | "pseudo_invalid" | "pseudo_taken" | "no_game" | "bad_mode" | "bad_phase" | "kicked" | "rate_limited";

/**
 * salon : une TV affiche, tous jouent sur leur téléphone (le premier joueur est admin).
 * host : l'écran de l'admin sert d'affichage et de contrôle ; il ne joue pas (il joue depuis un second appareil).
 * distance : chacun a ses réponses et l'affichage sur son propre écran.
 */
export type RoomMode = "salon" | "host" | "distance" | "hybride";

export type RoomPhase = "lobby" | "playing" | "results" | "closed";

export interface PlayerInfo {
  playerId: string;
  pseudo: string;
  avatar: string;
  score: number;
  /** Victoires de la soirée (jeux gagnés). */
  wins: number;
  present: boolean;
}

export interface RoomView {
  roomId: string;
  code: string;
  mode: RoomMode;
  phase: RoomPhase;
  locked: boolean;
  hostId: string | null;
  /** Jeu choisi par l'hôte (null = choix en attente). */
  selectedGame: string | null;
  /** Étape du choix en cours chez l'hôte (null = aucun choix en cours) et thème survolé le cas échéant. Éphémère. */
  choosing: ChoosingState | null;
  players: PlayerInfo[];
  /** Hôte injoignable : heure serveur (ms) où la room sera fermée s'il ne revient pas. Absent sinon. */
  hostCloseAt?: number;
  /** Lobby : questions proposées par les joueurs (jamais leur auteur) ; `mine` = celles du destinataire. */
  suggest?: { mine: number; total: number; max: number };
  you: { role: "display" | "host" | "player"; playerId?: string };
  games: string[];
  /** `scores` = points de la partie en cours (locaux) ; `players[].score` = score global de la room. */
  game?: { id: string; view: unknown; scores?: Record<string, number>; /** Points de soirée de la partie (convertis, joueurs présents). */ points?: Record<string, number> };
}

/** Brouillon de l'assistant de l'hôte, recopié à l'écran principal : jeu survolé, thème, recherche en cours et réglages. */
export const SUGGEST_MIN_LEN = 8;
export const SUGGEST_MAX_LEN = 100;
export const SUGGEST_MAX_EACH = 2;
export const SUGGEST_MAX_TOTAL = 30;

export interface ChoosingState { step: "game" | "theme" | "settings"; theme?: string; game?: string; q?: string; more?: string; opts?: Record<string, string | number | boolean> }

export type ServerMessage =
  | { t: "view"; view: RoomView }
  | { t: "welcome"; playerId: string; roomId: string }
  | { t: "pairing"; code: string; expiresAt: number }
  | { t: "emoji"; id: string; playerId: string; emoji: string }
  | { t: "sync.pong"; clientTime: number; serverTime: number }
  | { t: "error"; code: ErrorCode; message: string };
