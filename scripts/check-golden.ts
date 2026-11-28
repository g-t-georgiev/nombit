/// <reference types="node" />
// Pre-commit check (.vite-hooks/pre-commit): the golden replays still play back exactly on this
// build. A failure means what a frame does changed: if that was intended, `vp run golden:update`
// re-records them; if not, it's a bug.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import GameEngine from "../src/game/GameEngine";
import { type Replay, playReplay } from "../src/game/replay";

const GOLDEN_DIR = join(import.meta.dirname, "..", "tests", "golden");

const problems: string[] = [];
for (const name of readdirSync(GOLDEN_DIR).filter((f) => f.endsWith(".json"))) {
  const replay = JSON.parse(readFileSync(join(GOLDEN_DIR, name), "utf8")) as Replay;
  let result;
  try {
    result = playReplay(new GameEngine(0), replay);
  } catch (error) {
    problems.push(`${name}: could not be played (${String(error)})`);
    continue;
  }
  if (!result.matched) {
    problems.push(
      `${name}: plays differently between tick ${result.lastMatchedAt ?? replay.start.tick} and ${result.divergedAt}`
    );
  }
}

if (problems.length > 0) {
  console.error("Golden replays don't match this build:");
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    "If the change is intended: vp run golden:update (re-records them), then commit.\n" +
      "If not, it's a regression: see the tick above (the agent's loadReplay can stop there)."
  );
  process.exit(1);
}
console.log("Golden replays match.");
