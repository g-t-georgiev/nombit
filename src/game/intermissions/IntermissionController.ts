import type { Intermission } from "./Intermission";
import { FirstIntermission } from "./FirstIntermission";
import { SecondIntermission } from "./SecondIntermission";
import { ThirdIntermission } from "./ThirdIntermission";

/**
 * Which intermission follows which level: the level that was just cleared, and a factory for its
 * intermission. As on the original: the first follows level 2 (seen on footage), the second level
 * 5, and the third levels 9, 13 and 17; none after that.
 */
export const INTERMISSION_SCHEDULE: ReadonlyMap<number, () => Intermission> = new Map<
  number,
  () => Intermission
>([
  [2, () => new FirstIntermission()],
  [5, () => new SecondIntermission()],
  [9, () => new ThirdIntermission()],
  [13, () => new ThirdIntermission()],
  [17, () => new ThirdIntermission()],
]);

/**
 * Hands the engine the intermission that follows a level (or none). It keeps one instance per
 * level, so a scene's own state (if a subclass has any) lasts for the whole intermission. Nothing
 * here is game state: which intermission plays follows from the level, and how far it is from the
 * round phase's timer.
 */
export class IntermissionController {
  private readonly made = new Map<number, Intermission>();

  constructor(
    private readonly schedule: ReadonlyMap<number, () => Intermission> = INTERMISSION_SCHEDULE
  ) {}

  /** The intermission played after clearing `level`, or null if the next level starts at once. */
  public after(level: number): Intermission | null {
    const cached = this.made.get(level);
    if (cached) return cached;
    const make = this.schedule.get(level);
    if (!make) return null;
    const intermission = make();
    this.made.set(level, intermission);
    return intermission;
  }
}
