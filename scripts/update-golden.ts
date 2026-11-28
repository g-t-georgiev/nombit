/// <reference types="node" />
// Re-records the golden replays after an intended change to what a tick does:
//   vp run golden:update
// Review which goldens changed, and commit them with the change. To prove a refactor plays the
// same even though every hash changed, compare play traces (scripts/play-trace.ts).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GOLDEN_SCENARIOS } from "../tests/golden/scenarios";

const GOLDEN_DIR = join(import.meta.dirname, "..", "tests", "golden");
mkdirSync(GOLDEN_DIR, { recursive: true });

for (const scenario of GOLDEN_SCENARIOS) {
  const file = join(GOLDEN_DIR, `${scenario.name}.json`);
  const replay = scenario.record();
  writeFileSync(file, JSON.stringify(replay) + "\n");
  console.log(
    `${scenario.name}: ${replay.endTick} ticks, ${replay.inputs.length} inputs, ${replay.checkpoints.length} checkpoints -> ${file}`
  );
}
