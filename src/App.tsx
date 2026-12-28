import "./game/assetFolders"; // reads the mazes, the drawings and the skins as the page loads
import { ArcadeCabinet } from "./components/ArcadeCabinet";
import { AssetNotices } from "./components/AssetNotice";
import { CLASSIC_LEVEL_ID } from "./game/levels";
import { type LevelLibrary, levelLibrary, pickMaze } from "./game/levelLibrary";
import { GAME_TITLE_CAPS } from "./brand";

/**
 * The page: the game, or, when its maze file can't be used and there is no fallback (production
 * builds), what went wrong instead of the game.
 */
export default function App({
  library = levelLibrary,
  fallback = import.meta.env.DEV,
}: {
  library?: LevelLibrary;
  fallback?: boolean;
}) {
  const { problem } = pickMaze(library, CLASSIC_LEVEL_ID, fallback);
  if (problem?.instead !== null) return <ArcadeCabinet library={library} fallback={fallback} />;
  return (
    <main className="h-[100dvh] bg-neutral-950 text-white font-mono flex flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-bold tracking-widest">{GAME_TITLE_CAPS}</h1>
      <p className="text-sm text-neutral-400">
        The game can&apos;t start: its maze didn&apos;t load.
      </p>
      <AssetNotices maze={problem} />
    </main>
  );
}
