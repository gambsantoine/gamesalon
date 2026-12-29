import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { quizGame } from "@canape/game-quiz";
import { blindTestGame } from "@canape/game-blindtest";
import { whoIsMostGame } from "@canape/game-whoismost";
import { undercoverGame } from "@canape/game-undercover";
import { werewolfGame } from "@canape/game-werewolf";
import { uywGame } from "@canape/game-uyw";
import type { GameModule } from "@canape/core";
import { createApp } from "./app.js";

const dataDir = resolve(process.env.DATA_DIR ?? "data");
mkdirSync(dataDir, { recursive: true });
const app = createApp({
  dbPath: resolve(dataDir, "salon.sqlite"),
  staticDir: process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined,
  games: [quizGame as unknown as GameModule, blindTestGame as unknown as GameModule, whoIsMostGame as unknown as GameModule, undercoverGame as unknown as GameModule, werewolfGame as unknown as GameModule, uywGame as unknown as GameModule],
});
const port = await app.listen(Number(process.env.PORT ?? 3000));
console.log(`canape-club server on :${port}`);
