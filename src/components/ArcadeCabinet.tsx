import { GAME_TITLE, GAME_TITLE_CAPS } from "../brand";
import type { Direction } from "../types";
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import gameSound from "../game/sound/GameSound";
import { CANVAS_HEIGHT, CANVAS_WIDTH } from "../game/constants";
import GameEvents from "../core/EventBus";
import GameEngine from "../game/GameEngine";
import { GameRunner } from "../game/GameRunner";
import { AgentDriver } from "../agent/AgentDriver";
import GameRenderer from "../game/GameRenderer";
import { HighScoresModal, getStoredHighScores } from "./HighScoresModal";
import { HUD } from "./HUD";
import { PanelTransitionWrapper } from "./PanelTransitionWrapper";
import { LabPanel } from "./LabPanel";
import { ReplayBar } from "./ReplayBar";
import { decodeReplay, replayCodeFromHash } from "../game/replayShare";
import { learnOverlayActive } from "../game/render/playerOverlay";
import { type RulesPreset, applyRulesPreset, applyRulesPresetTo } from "../game/presets";
import {
  PREF_COLORBLIND,
  PREF_PRESET,
  PREF_REDUCED_FLASH,
  PREF_COIN_MODE,
  PREF_MAZE,
  PREF_RELEASE,
  loadPreference,
  savePreference,
} from "../utils/preferences";
import { OptionsPanel } from "./OptionsPanel";
import { RestartPanel } from "./RestartPanel";
import { VirtualDpad } from "./VirtualDpad";
import { DiagnosticConsole } from "../diagnostics/components/DiagnosticConsole";
import { type DocsRoute, openDocs, parseDocsHash } from "../docs/route";
import { DocsErrorBoundary } from "./DocsErrorBoundary";
import { BUILD_BRANCH } from "../buildInfo";
import { type LevelLibrary, type MazeProblem, levelRef, pickMaze } from "../game/levelLibrary";
import { skinLibrary } from "../game/skinLibrary";
import { keepSkin } from "../utils/skinChoice";
import { type StudioGame, levelChanged, linkGame } from "../game/studio";
import { AssetNotices } from "./AssetNotice";
// The asset folders the Studio writes to (sprites, levels): read now, again when they change
import { skin } from "../assets/skin";

// The manual is loaded when it is first opened: the game's bundle doesn't carry it
const loadDocsPage = () => lazy(() => import("./DocsPage"));
/** The first try, shared: once loaded, the manual opens at once, even after a remount. */
const firstDocsPage = loadDocsPage();
import { useGameEvent } from "../hooks/useGameEvent";
import { setSetting, settingsChanged, useSettingsVersion } from "../hooks/useEngineSettings";
import { usePanels } from "../hooks/usePanels";
import { useGameOver } from "../hooks/useGameOver";
import { useReplays } from "../hooks/useReplays";
import { useGameInput } from "../hooks/useGameInput";

/**
 * The game screen (plan M3): creates the session (engine, runner, renderer) and wires the hooks
 * (panels, game over, replays, input) to the markup. Settings are read from the engine itself.
 */
export const ArcadeCabinet: React.FC<{
  /** The mazes there are. */
  library: LevelLibrary;
  /** Play the built-in maze when the game's own can't be (development builds). */
  fallback: boolean;
}> = ({ library, fallback }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const engineRef = useRef<GameEngine | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const runnerRef = useRef<GameRunner | null>(null);

  const scoreData = useGameEvent(GameEvents, "SCORE_CHANGED", () => {
    const stored = getStoredHighScores();
    const highest = stored.length > 0 ? stored[0].score : 10000;
    return { score: 0, highScore: highest };
  });
  const level = useGameEvent(GameEvents, "LEVEL_CHANGED", () => 1);
  const playState = useGameEvent(GameEvents, "PLAY_STATE_CHANGED", () => "READY");

  const [, setUiTick] = useState(0);
  const refresh = () => setUiTick((t) => t + 1);

  // UI-only state; everything that is a game setting is read from the engine below (O2)
  // The maze chosen in Options, and the mazes there are (they change with the skin, and as the
  // Studio writes levels)
  const [mazeKey, setMazeKey] = useState<string>(
    () => loadPreference<string>(PREF_MAZE) ?? "classic"
  );
  const mazeKeyRef = useRef(mazeKey);
  mazeKeyRef.current = mazeKey;
  const [mazes, setMazes] = useState(library.entries);
  const [mazeProblem, setMazeProblem] = useState<MazeProblem | null>(null);
  const [rulesPreset, setRulesPreset] = useState<RulesPreset>(
    () => loadPreference<RulesPreset>(PREF_PRESET) ?? "ARCADE"
  );
  // The skin in use (skinLibrary has read the page's address and the last choice), and the ones
  // there are
  const [skinId, setSkinId] = useState(skinLibrary.chosen);
  const [skins, setSkins] = useState(skinLibrary.entries);
  useEffect(() => {
    const update = () => {
      setSkinId(skinLibrary.chosen);
      setSkins(skinLibrary.entries);
    };
    update();
    return skinLibrary.onChange(update);
  }, []);
  useEffect(() => gameSound.chooseSet(skinId), [skinId]);
  const [showDpad, setShowDpad] = useState(false);
  // The column's height besides the screen (the HUD, the replay bar), measured: the screen gets
  // what is left of the window's height
  const hudRef = useRef<HTMLDivElement | null>(null);
  const replayRef = useRef<HTMLDivElement | null>(null);
  const [chrome, setChrome] = useState({ hudW: 0, hudH: 48, replayH: 0 });
  // Short landscape screens (a phone on its side): the HUD goes beside the screen, a column
  const [sideHud, setSideHud] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(orientation: landscape) and (max-height: 520px)");
    const update = () => setSideHud(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const measure = () =>
      setChrome({
        hudW: hudRef.current?.offsetWidth ?? 0,
        hudH: hudRef.current?.offsetHeight ?? 0,
        replayH: replayRef.current?.offsetHeight ?? 0,
      });
    const observer = new ResizeObserver(measure);
    if (hudRef.current) observer.observe(hudRef.current);
    if (replayRef.current) observer.observe(replayRef.current);
    measure();
    return () => observer.disconnect();
  }, []);

  useSettingsVersion(); // re-render when a setting changes
  const engine = engineRef.current;
  const turbo = runnerRef.current?.playerRules.turbo ?? false;
  const soundEnabled = engine?.settings.soundEnabled ?? true;
  const crtFilter = engine?.settings.crtFilter ?? false;
  const learnOverlayOn = engine ? learnOverlayActive(engine) : false;
  const showDiagnostics = engine?.settings.showDiagnosticConsole ?? false;
  const releaseClears = engine?.settings.releaseClearsBuffer ?? false;
  const reducedFlash = engine?.settings.reducedFlash ?? false;
  const coinMode = runnerRef.current ? !runnerRef.current.cabinet.freePlay : false;
  const colorblindPalette = engine?.settings.colorblindPalette ?? false;

  const panels = usePanels(engineRef, runnerRef, refresh);
  const gameOver = useGameOver(engineRef, runnerRef, panels.setShowRestartPanel);
  const replays = useReplays(engineRef, runnerRef, panels.closeLab, refresh);

  /** Turbo (T, the HUD): for the player's game, never the demo or a watched replay. */
  const handleToggleTurbo = () => {
    const runner = runnerRef.current;
    if (!runner) return;
    runner.changeRules({ turbo: !runner.playerRules.turbo });
    settingsChanged();
  };

  // The manual (DOC1): open while the URL is a docs link (#docs/...), holding the game
  const [docsRoute, setDocsRoute] = useState<DocsRoute | null>(() => parseDocsHash(location.hash));
  const docsOpenRef = useRef(docsRoute !== null);
  docsOpenRef.current = docsRoute !== null;
  useEffect(() => {
    const onHash = () => setDocsRoute(parseDocsHash(location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    runnerRef.current?.setPaused("docs", docsRoute !== null);
    refresh();
  }, [docsRoute]);
  const closeDocs = () => {
    history.replaceState(null, "", location.pathname + location.search);
    setDocsRoute(null);
  };
  const closeDocsRef = useRef(closeDocs);
  closeDocsRef.current = closeDocs;
  // A failed load stays failed in React: each try gets a fresh request for the manual's code
  const [docsAttempt, setDocsAttempt] = useState(0);
  const DocsPage = useMemo(
    () => (docsAttempt === 0 ? firstDocsPage : loadDocsPage()),
    [docsAttempt]
  );

  const input = useGameInput(engineRef, runnerRef, {
    docsOpen: () => docsOpenRef.current,
    closeDocs: () => closeDocsRef.current(),
    anyPanelOpen: () => panels.anyPanelOpenRef.current,
    labOpen: () => panels.labRef.current !== null,
    togglePause: panels.togglePause,
    closeAllPanels: panels.closeAllPanels,
    toggleLab: panels.toggleLab,
    toggleOptions: () => panels.setShowOptions((open) => !open),
    toggleTurbo: handleToggleTurbo,
    exitReplay: replays.exitReplay,
    refresh,
  });

  // The agent driver edits state between ticks: re-render what reads the engine directly
  useEffect(() => {
    const onUiSync = () => refresh();
    GameEvents.on("UI_SYNC", onUiSync);
    return () => GameEvents.off("UI_SYNC", onUiSync);
  }, []);

  // The session: engine, runner and renderer, created once on mount
  useEffect(() => {
    const stored = getStoredHighScores();
    const highest = stored.length > 0 ? stored[0].score : 10000;

    const engine = new GameEngine(highest);
    engineRef.current = engine;
    // The player's remembered rules preset, joystick feel and display options
    const preset = loadPreference<RulesPreset>(PREF_PRESET);
    if (preset === "ARCADE" || preset === "MODERN") applyRulesPreset(engine, preset);
    engine.settings.releaseClearsBuffer = loadPreference<boolean>(PREF_RELEASE) === true;
    engine.settings.reducedFlash = loadPreference<boolean>(PREF_REDUCED_FLASH) === true;
    engine.settings.colorblindPalette = loadPreference<boolean>(PREF_COLORBLIND) === true;
    // The chosen maze for the games to come (the game's own if it's gone or can't be played), again
    // whenever they change (LDtk saves one, another skin is chosen); what can't be played is reported
    const applyMaze = () => {
      const { maze, id, problem } = pickMaze(library, mazeKeyRef.current, fallback);
      engine.setMaze(maze, id);
      setMazes(library.entries);
      setMazeProblem(problem);
    };
    applyMaze();
    engine.drainEvents(); // the engine made a game on the built-in maze: start over on this one
    engine.initGame(1);
    const stopLevelWatch = library.onChange(applyMaze);
    engine.replayLog.reset(engine); // the recording starts with these settings
    const runner = new GameRunner(engine);
    runnerRef.current = runner;
    runner.cabinet.freePlay = loadPreference<boolean>(PREF_COIN_MODE) !== true;
    if (docsOpenRef.current) runner.setPaused("docs", true); // opened on a docs link

    // Touch devices get the on-screen D-pad
    if ("ontouchstart" in window || navigator.maxTouchPoints > 0) setShowDpad(true);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      const renderer = new GameRenderer(ctx);
      rendererRef.current = renderer;
      runner.renderer = renderer;
      renderer.practice = runner.practice;
      renderer.latency = runner.latency;
      renderer.popups = runner.popups;
      renderer.cabinet = runner.cabinet;
    }

    // The canvas has as many pixels as it shows (it grows with the window): sharp at any size
    const fitCanvas = () => {
      const r = rendererRef.current;
      if (!canvas || !r) return;
      const shown = canvas.getBoundingClientRect().width;
      if (shown <= 0) return;
      const scale = (shown * (window.devicePixelRatio || 1)) / CANVAS_WIDTH;
      const width = Math.round(CANVAS_WIDTH * scale);
      if (canvas.width === width) return;
      canvas.width = width;
      canvas.height = Math.round(CANVAS_HEIGHT * scale);
      r.setScale(scale);
      r.render(engine);
    };
    const canvasResize = new ResizeObserver(fitCanvas);
    if (canvas) canvasResize.observe(canvas);
    window.addEventListener("resize", fitCanvas); // a new pixel ratio (zoom, another screen)
    fitCanvas();

    // Gamepads are polled before every tick
    runner.onPreUpdate = () => input.poll();

    // The page opens on the attract loop, as the machine does (a replay link opens the viewer
    // instead). The engine made a game when it was created: drop its start (and its tune).
    if (!replayCodeFromHash(location.hash)) {
      runner.cabinet.enterAttract();
      engine.drainEvents();
    }

    runner.start();

    // A new engine (first load, or a dev-server reload) starts with every panel closed
    panels.setLab(null);
    panels.setShowRestartPanel(false);
    panels.setShowHighScores(false);
    settingsChanged(); // the settings above now come from the engine

    // A replay link (#replay=...) opens the viewer (T12)
    const code = replayCodeFromHash(location.hash);
    if (code) {
      decodeReplay(code)
        .then((replay) => {
          runner.viewer.start(replay);
          refresh();
        })
        .catch((error: unknown) => console.warn("Could not open the replay link:", error));
    }

    // Dev builds: the agent driver for automated play-testing from the console or tools
    if (import.meta.env.DEV) {
      window.gameAgent = new AgentDriver(engine, runner);
      window.gameAssets = skin;
    }

    // New art (the Studio, or gameAssets.replace in the console) shows at once, paused too
    const stopSkinWatch = skin.onChange(() => runner.renderer?.render(engine));

    return () => {
      runner.stop();
      canvasResize.disconnect();
      window.removeEventListener("resize", fitCanvas);
      stopSkinWatch();
      stopLevelWatch();
      if (import.meta.env.DEV) {
        delete window.gameAgent;
        delete window.gameAssets;
      }
    };
    // Once per mount: the hooks' functions read refs, so the first ones stay valid
  }, []);

  // --- Actions ---

  /** Redraws the (held) game so a display option shows at once behind the panel. */
  const redraw = () => {
    const runner = runnerRef.current;
    if (runner && engineRef.current) runner.renderer?.render(engineRef.current);
  };

  // Rules preset and joystick feel (Phase 5), remembered in this browser
  /** A maze from Options: for the next level, new game or restart, remembered in this browser. */
  const handleSelectMaze = (key: string) => {
    const entry = library.get(key);
    if (!entry?.maze) return;
    const choice = library.choiceOf(entry);
    engineRef.current?.setMaze(entry.maze, entry.key);
    setMazeProblem(null);
    setMazeKey(choice);
    savePreference(PREF_MAZE, choice);
  };

  const handleSelectPreset = (preset: RulesPreset) => {
    const runner = runnerRef.current;
    if (!runner) return;
    applyRulesPresetTo(runner, preset);
    setRulesPreset(preset);
    savePreference(PREF_PRESET, preset);
    settingsChanged();
  };

  const handleToggleReleaseClears = () => {
    const e = engineRef.current;
    if (!e) return;
    setSetting(e, "releaseClearsBuffer", !e.settings.releaseClearsBuffer);
    savePreference(PREF_RELEASE, e.settings.releaseClearsBuffer);
  };

  const handleToggleSound = () => {
    const e = engineRef.current;
    if (!e) return;
    setSetting(e, "soundEnabled", !e.settings.soundEnabled);
    gameSound.setEnabled(e.settings.soundEnabled);
  };

  const handleSelectSkin = (id: string | null) => {
    void skinLibrary.choose(id);
    keepSkin(id);
  };

  const handleToggleCrt = () => {
    const e = engineRef.current;
    if (e) setSetting(e, "crtFilter", !e.settings.crtFilter);
  };

  /** Coin mode on or off (the cabinet's free play); leaving the start screen if it goes off. */
  const toggleCoinMode = () => {
    const cabinet = runnerRef.current?.cabinet;
    if (!cabinet) return;
    cabinet.freePlay = !cabinet.freePlay;
    savePreference(PREF_COIN_MODE, !cabinet.freePlay);
    if (cabinet.freePlay && cabinet.state === "CREDIT") cabinet.enterAttract();
    refresh(); // the switch shows its new state
    redraw();
  };

  const toggleDisplayOption = (key: "reducedFlash" | "colorblindPalette", pref: string) => {
    const e = engineRef.current;
    if (!e) return;
    setSetting(e, key, !e.settings[key]);
    savePreference(pref, e.settings[key]);
    redraw();
  };

  const handleRestartLevel = () => {
    if (!engineRef.current) return;
    gameOver.cancelDelayedPanel();
    runnerRef.current?.cabinet.restartLevel(); // as many players as the game had
    runnerRef.current?.setPaused("user", false);
    panels.setShowRestartPanel(false);
    gameOver.setIsGameOver(false);
  };

  const handleNewGame = () => {
    if (!engineRef.current) return;
    gameOver.cancelDelayedPanel();
    runnerRef.current?.cabinet.newGame(); // as many players as the game had
    runnerRef.current?.setPaused("user", false);
    panels.setShowRestartPanel(false);
    gameOver.setIsGameOver(false);
  };

  // The Studio's link (dev builds): which level is played, and its Play button
  const studioGame: StudioGame = {
    currentLevel: () => {
      const engine = engineRef.current;
      if (!engine) return null;
      // In a game, the maze it started on; before one, the maze the next game will play
      const inGame = runnerRef.current?.cabinet.state === "GAME";
      const { id, template } = inGame
        ? engine.mazeInPlay
        : { id: engine.mazeId, template: engine.mazeTemplate };
      return template ? levelRef(library.get(id)) : null;
    },
    playLevel: async (ref) => {
      // The file as it is now: LDtk may have saved it just before, ahead of the hot update
      if (ref.file.endsWith(".ldtk")) {
        const response = await fetch(`/${ref.file}`, { cache: "no-store" });
        // For a file that is not there, the dev server answers with the page itself
        const isPage = response.headers.get("content-type")?.includes("text/html");
        if (!response.ok || isPage) throw new Error(`The game has no level file ${ref.file}.`);
        library.setFile(ref.file, await response.text());
      }
      const { key } = library.find(ref);
      if (docsOpenRef.current) closeDocsRef.current();
      if (runnerRef.current?.viewer.state.active) replays.exitReplay();
      panels.closeAllPanels();
      handleSelectMaze(key);
      handleNewGame();
    },
  };
  const studioGameRef = useRef(studioGame);
  studioGameRef.current = studioGame;
  useEffect(
    () =>
      linkGame({
        currentLevel: () => studioGameRef.current.currentLevel(),
        playLevel: (ref) => studioGameRef.current.playLevel(ref),
      }),
    []
  );
  const playedLevel = JSON.stringify(studioGame.currentLevel());
  useEffect(() => levelChanged(), [playedLevel]);

  const handleOpenRestartPanel = () => {
    const isOver = gameOver.isGameOver || engineRef.current?.playState === "GAME_OVER";
    gameOver.setIsGameOver(isOver);
    panels.setShowRestartPanel(true);
  };

  const { lab } = panels;

  return (
    <div className="h-[100dvh] overflow-hidden overscroll-none bg-neutral-950 text-white flex flex-col items-center px-1 pt-1 sm:px-4 sm:pt-2 selection:bg-yellow-500 selection:text-black font-sans">
      {/* Top bar: icons only on narrow screens */}
      <header className="w-full max-w-4xl shrink-0 flex items-center justify-between gap-2 py-1.5 px-2 sm:px-3 border-b border-neutral-800 text-xs text-neutral-400">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base">🕹️</span>
          <span className="font-bold tracking-wider text-white text-xs sm:text-sm truncate">
            {GAME_TITLE_CAPS}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => openDocs({ chapter: "", anchor: null })}
            className="px-2 sm:px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            title="The manual: how to play, how it works, tools and API (the game waits)"
            aria-label="Manual"
          >
            📖<span className="hidden sm:inline">Manual</span>
          </button>
          <button
            onClick={() => panels.setShowOptions(true)}
            className="px-2 sm:px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Options"
            aria-label="Options"
          >
            ⚙️<span className="hidden sm:inline">Options</span>
          </button>
          <button
            onClick={() => panels.setShowHighScores(true)}
            className="px-2 sm:px-3 py-1.5 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-yellow-300 hover:bg-yellow-500/20 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            title="High scores"
            aria-label="Scores"
          >
            🏆<span className="hidden sm:inline">Scores</span>
          </button>
        </div>
      </header>

      {/*
        The game takes the rest of the window and never scrolls: the column (HUD, screen, replay
        bar) is as wide as the space allows for the screen's 28:36 shape. In landscape the D-pad
        goes beside it, in portrait below it.
      */}
      <main className="w-full max-w-6xl flex-1 min-h-0 flex flex-col landscape:flex-row items-center justify-center gap-1 sm:gap-3 py-1 sm:py-2">
        <div className="flex-1 min-h-0 min-w-0 w-full self-stretch flex items-start landscape:items-center justify-center [container-type:size]">
          <div
            className={sideHud ? "flex flex-row h-full max-h-full" : "flex flex-col"}
            style={{
              width: sideHud
                ? `min(100cqw, calc((100cqh - ${chrome.replayH}px) * 28 / 36 + ${chrome.hudW}px))`
                : `min(100cqw, calc((100cqh - ${chrome.hudH + chrome.replayH}px) * 28 / 36))`,
            }}
          >
            <div ref={hudRef} className={sideHud ? "shrink-0 h-full" : undefined}>
              <HUD
                turbo={turbo}
                onToggleTurbo={handleToggleTurbo}
                labOpen={lab !== null}
                onToggleLab={() => panels.toggleLab(panels.labRef.current ?? "LEARN")}
                learnOverlayOn={learnOverlayOn}
                paused={playState === "PAUSED"}
                pausedBy={runnerRef.current?.pausedBy ?? []}
                onTogglePause={panels.togglePause}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                crtFilter={crtFilter}
                onToggleCrt={handleToggleCrt}
                showDpad={showDpad}
                onToggleDpad={() => setShowDpad(!showDpad)}
                onOpenRestart={handleOpenRestartPanel}
                restartPanelOpen={panels.showRestartPanel}
                isGameOver={gameOver.isGameOver}
                vertical={sideHud}
              />
            </div>

            <div className="flex flex-col flex-1 min-w-0">
              {/* The screen: swipes and taps on it steer and start (no page gestures over it) */}
              <div
                ref={containerRef}
                onTouchStart={input.onTouchStart}
                onTouchEnd={input.onTouchEnd}
                onClick={input.onClick}
                className={`relative w-full aspect-[28/36] bg-black border-x border-b border-neutral-800 ${sideHud ? "border-t rounded-r-xl" : "rounded-b-xl"} flex items-center justify-center overflow-hidden shadow-2xl touch-none`}
              >
                <canvas
                  ref={canvasRef}
                  style={{ width: "100%", height: "100%", imageRendering: "pixelated" }}
                  className="block"
                />
              </div>

              <div ref={replayRef}>
                {runnerRef.current?.viewer.state.active && (
                  <ReplayBar runner={runnerRef.current} onExit={replays.exitReplay} />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* On-screen D-pad (touch devices; the D-pad button in the HUD shows or hides it) */}
        {showDpad && engineRef.current && (
          <div className="shrink-0">
            <VirtualDpad
              onDirection={(dir: Direction) =>
                dir !== "NONE" && input.dpad.press(dir, performance.now())
              }
              currentDir={engineRef.current.nibble.dir}
            />
          </div>
        )}
      </main>

      {/* Restart Game Panel Modal */}
      <PanelTransitionWrapper
        panelId="RESTART_PANEL"
        isOpen={panels.showRestartPanel}
        onClose={() => panels.setShowRestartPanel(false)}
      >
        <RestartPanel
          score={scoreData.score}
          highScore={scoreData.highScore}
          level={level}
          isGameOver={gameOver.isGameOver}
          practiceAssisted={engineRef.current?.practiceAssisted ?? false}
          onRestartLevel={handleRestartLevel}
          onNewGame={handleNewGame}
          onClose={() => panels.setShowRestartPanel(false)}
        />
      </PanelTransitionWrapper>

      {/* Lab: Learn, Practice and (dev) Debug tabs in one panel (T11) */}
      <PanelTransitionWrapper panelId="LAB_PANEL" isOpen={lab !== null} onClose={panels.closeLab}>
        {engineRef.current && lab && (
          <LabPanel
            engine={engineRef.current}
            tab={lab}
            onTab={panels.setLab}
            onClose={panels.closeLab}
            onUpdate={() => {
              const e = engineRef.current;
              if (!e) return;
              GameEvents.emit("SCORE_CHANGED", { score: e.score, highScore: e.highScore });
              runnerRef.current?.renderer?.render(e);
              refresh();
            }}
            onVisualSettingsChange={settingsChanged}
            practice={runnerRef.current?.practice}
            runner={runnerRef.current ?? undefined}
            clips={replays.clips}
          />
        )}
      </PanelTransitionWrapper>

      {/* Options: rules, controls, display and the cabinet, remembered in this browser */}
      <PanelTransitionWrapper
        panelId="OPTIONS"
        isOpen={panels.showOptions}
        onClose={() => panels.setShowOptions(false)}
      >
        <OptionsPanel
          reducedFlash={reducedFlash}
          onToggleReducedFlash={() => toggleDisplayOption("reducedFlash", PREF_REDUCED_FLASH)}
          colorblindPalette={colorblindPalette}
          onToggleColorblindPalette={() =>
            toggleDisplayOption("colorblindPalette", PREF_COLORBLIND)
          }
          coinMode={coinMode}
          onToggleCoinMode={toggleCoinMode}
          mazes={mazes}
          mazeKey={library.chosen(mazeKey).key}
          onSelectMaze={handleSelectMaze}
          skins={skins}
          skinId={skinId}
          onSelectSkin={handleSelectSkin}
          rulesPreset={rulesPreset}
          onSelectPreset={handleSelectPreset}
          releaseClears={releaseClears}
          onToggleReleaseClears={handleToggleReleaseClears}
          onClose={() => panels.setShowOptions(false)}
        />
      </PanelTransitionWrapper>

      {/* High Scores Modal */}
      <PanelTransitionWrapper
        panelId="HIGH_SCORES"
        isOpen={panels.showHighScores}
        onClose={() => {
          panels.setShowHighScores(false);
          gameOver.clearPendingScores();
        }}
      >
        <HighScoresModal
          pendingNewScore={gameOver.pendingScore}
          onScoreSubmitted={gameOver.nextPendingScore}
          onClose={() => {
            panels.setShowHighScores(false);
            gameOver.clearPendingScores();
          }}
        />
      </PanelTransitionWrapper>

      {/* Floating Interactive Diagnostic & Invariants Console HUD */}
      {engineRef.current && showDiagnostics && (
        <DiagnosticConsole
          engine={engineRef.current}
          onClose={() => {
            const e = engineRef.current;
            if (e) setSetting(e, "showDiagnosticConsole", false);
          }}
        />
      )}

      {/* A maze file or drawings that can't be used: over everything, until closed or fixed */}
      <AssetNotices maze={mazeProblem} />

      {/* The manual, over everything; the game waits behind it */}
      {docsRoute && (
        <DocsErrorBoundary
          key={docsAttempt}
          attempt={docsAttempt}
          onRetry={() => setDocsAttempt((n) => n + 1)}
          onClose={closeDocs}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-[60] bg-neutral-950 text-neutral-400 flex items-center justify-center text-sm">
                Opening the manual…
              </div>
            }
          >
            <DocsPage route={docsRoute} onClose={closeDocs} />
          </Suspense>
        </DocsErrorBoundary>
      )}

      {/* Footer Info */}
      <footer className="hidden sm:block [@media(max-height:560px)]:hidden w-full max-w-4xl shrink-0 py-1 px-3 border-t border-neutral-900 text-center text-[11px] text-neutral-500 font-mono">
        <span>{GAME_TITLE}: a study of a 1980 arcade maze game&apos;s mechanics</span>
        {BUILD_BRANCH && <span className="ml-2 text-amber-500">· build: {BUILD_BRANCH}</span>}
      </footer>
    </div>
  );
};
