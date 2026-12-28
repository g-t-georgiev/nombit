# Game assets written by Game Studio 2D

The Studio's tools write the game's art and mazes here, as `gs2d.json` (at the repository's
root) says. The game reads both folders when its page loads, and again in dev builds whenever a
file changes (`src/game/assetFolders.ts`).

- `sprites/`: sprite sheets (`*.sheet.json`, or TexturePacker JSON) with their images beside
  them, and optional `*.animation.json`. Clips come from the sprites' names
  (`nibble.move.left/0`, `/1`...; see the manual, "Sprites, animations and skins"). The
  sheet there is the game's own art, packed from the Aseprite drawings in `art/sprites/`: edit
  those, not the sheet.
- `levels/`: LDtk projects (`*.ldtk`, each level a maze) and the Studio's older levels
  (`*.level.json`): mazes to choose in Options → Maze. `maze.ldtk` is the game's own maze, played
  by default: a production build doesn't start without it. `vp run level:export`
  writes the built-in maze as one, to start from.

A skin's drawings and sounds are in its own folder, `skins/<id>/`, with a `gs2d.json` of its own (see
the manual, "Making a skin").
