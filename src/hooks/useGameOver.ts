import { type MutableRefObject, useEffect, useRef, useState } from "react";
import GameEvents from "../core/EventBus";
import { uiConfig } from "../config/ui.config";
import type GameEngine from "../game/GameEngine";
import type { GameRunner } from "../game/GameRunner";
import { getStoredHighScores } from "../components/HighScoresModal";
import type { PlayState } from "../types";

export interface PendingScore {
  score: number;
  level: number;
  /** A two-player game: whose score, and that it was a two-player game. */
  player?: 1 | 2;
  players?: 1 | 2;
}

/**
 * Game over in the UI (plan M3): the Restart panel opens after a short delay so the player sees
 * the board, a score good enough for the table is offered to it, and a rewind out of a game over
 * undoes all of that.
 */
export function useGameOver(
  engineRef: MutableRefObject<GameEngine | null>,
  runnerRef: MutableRefObject<GameRunner | null>,
  setShowRestartPanel: (open: boolean) => void
) {
  const [isGameOver, setIsGameOver] = useState(false);
  // Scores waiting to be entered in the table, first one shown first (two players: one each)
  const [pendingScores, setPendingScores] = useState<PendingScore[]>([]);
  const timerRef = useRef<number | null>(null);

  /** Cancels a Restart panel that is still waiting to open. */
  const cancelDelayedPanel = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    const onGameOver = (e: CustomEvent<number>) => {
      // A game over inside a replay being watched is part of the clip: no Restart panel (it
      // would hold the game and freeze the viewer before the end) and no high score offer
      if (runnerRef.current?.viewer.state.active) return;
      const finalScore = e.detail;
      setIsGameOver(true);
      cancelDelayedPanel();
      timerRef.current = window.setTimeout(() => {
        setShowRestartPanel(true);
      }, uiConfig.timings.gameOverRestartDelayMs);

      // A score that makes the table is offered to it: each player's, in a two-player game
      const engine = engineRef.current;
      if (!engine) return;
      const results = runnerRef.current?.cabinet.results ?? [
        { player: 1 as const, players: 1 as const, score: finalScore, level: engine.level },
      ];
      // A game played with practice aids isn't entered in the table (see practiceAssisted)
      if (engine.practiceAssisted) {
        setPendingScores([]);
        return;
      }
      const scores = getStoredHighScores();
      const lowest = scores.length < 10 ? 0 : scores[scores.length - 1].score;
      setPendingScores(
        results.filter((r) => r.score > 0 && (scores.length < 10 || r.score > lowest))
      );
    };

    // A rewind out of a game over brings the round back: drop the game-over UI (and a delayed
    // Restart panel that has not opened yet), so nothing covers the board while you play on.
    const onRewound = (e: CustomEvent<PlayState>) => {
      if (e.detail !== "GAME_OVER") {
        cancelDelayedPanel();
        setShowRestartPanel(false);
        setIsGameOver(false);
        setPendingScores([]);
      }
      runnerRef.current?.syncUi(); // score, lives, level and play state of the rewound frame
    };

    GameEvents.on("GAME_OVER", onGameOver);
    GameEvents.on("REWOUND", onRewound);
    return () => {
      GameEvents.off("GAME_OVER", onGameOver);
      GameEvents.off("REWOUND", onRewound);
      cancelDelayedPanel();
    };
    // The refs and the setter are stable for the component's life
  }, [engineRef, runnerRef, setShowRestartPanel]);

  return {
    isGameOver,
    setIsGameOver,
    /** The score to enter now, if any (the first waiting). */
    pendingScore: pendingScores[0] ?? null,
    /** That one is entered: the next waiting one (if any) comes up. */
    nextPendingScore: () => setPendingScores((queue) => queue.slice(1)),
    /** Drop them all (the table closed without entering them). */
    clearPendingScores: () => setPendingScores([]),
    cancelDelayedPanel,
  };
}
