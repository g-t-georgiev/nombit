# Game assets written by Game Studio 2D

What the game reads. The Studio's tools write here, as `gs2d.json` (at the repository's root) says;
what the files are made from is in `workFiles/`. The game reads these folders when its page loads,
and again in dev builds whenever a file changes (`src/game/assetFolders.ts`,
`src/audio/soundFiles.ts`).

- `sprites/`: sprite sheets (`*.sheet.json`, or TexturePacker JSON) with their images beside
  them, and optional `*.animation.json`. Clips come from the sprites' names
  (`nibble.move.left/0`, `/1`...; see the manual, "Sprites, animations and skins"). The
  sheet there is the game's own art, packed from the Aseprite drawings in `workFiles/sprites/`:
  edit those, not the sheet.
- `levels/`: LDtk projects (`*.ldtk`, each level a maze) and the Studio's older levels
  (`*.level.json`): mazes to choose in Options → Maze. `maze.ldtk` is the game's own maze, played
  by default: a production build doesn't start without it. `vp run level:export`
  writes the built-in maze as one, to start from.
- `sounds/`: the game's sounds (`*.sound.json`), one file for each. Once a sound has a work file
  (`.gs2dsound`, in `workFiles/sounds/`), edit that one: the Studio writes the sound here from it.

A skin has the same two folders in its own, `skins/<id>/`, with a `gs2d.json` of its own (see the
manual, "Making a skin").
