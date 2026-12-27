import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { demoGame } from "@salon/game-demo";
import { quizGame } from "@salon/game-quiz";
import { blindTestGame } from "@salon/game-blindtest";
import { whoIsMostGame } from "@salon/game-whoismost";
import { undercoverGame } from "@salon/game-undercover";
import { uywGame } from "@salon/game-uyw";
import type { GameModule } from "@salon/core";
import { createApp } from "./app.js";

const dataDir = resolve(process.env.DATA_DIR ?? "data");
mkdirSync(dataDir, { recursive: true });
const app = createApp({
  dbPath: resolve(dataDir, "salon.sqlite"),
  staticDir: process.env.STATIC_DIR ? resolve(process.env.STATIC_DIR) : undefined,
  games: [demoGame as unknown as GameModule, quizGame as unknown as GameModule, blindTestGame as unknown as GameModule, whoIsMostGame as unknown as GameModule, undercoverGame as unknown as GameModule, uywGame as unknown as GameModule],
});
const port = await app.listen(Number(process.env.PORT ?? 3000));
console.log(`salon-game server on :${port}`);
