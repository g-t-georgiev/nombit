import type { PadSnapshot } from "../../../src/input/gamepad";

/** A fake pad: plain data, as the Gamepad API is. */
export function pad(
  over: Partial<PadSnapshot> & { pressed?: number[]; axesAt?: Record<number, number> } = {}
): PadSnapshot {
  const axes = Array<number>(10).fill(0);
  axes[9] = 3.2857; // a hat at rest, on unmapped pads
  for (const [i, v] of Object.entries(over.axesAt ?? {})) axes[Number(i)] = v;
  return {
    id: over.id ?? "Generic USB Joystick (Vendor: 0079 Product: 0006)",
    index: over.index ?? 0,
    mapping: over.mapping ?? "",
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (over.pressed ?? []).includes(i) })),
    axes: over.axes ?? axes,
  };
}
