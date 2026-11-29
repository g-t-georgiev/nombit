/**
 * Moving through an open panel with the direction, confirm and back actions, so the panels work
 * with a gamepad alone (on a TV, with no mouse). The panel's controls in page order are its rows:
 * up and down move between them, left and right change a slider or a list's value (elsewhere they
 * move too), confirm clicks the one in focus. The focused control gets a visible ring
 * (`data-pad-focus`, styled in index.css). Tab and the mouse keep working as before.
 */

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** The panel on top, if one is open (panels are dialogs; the last one in the page is on top). */
export function openPanel(doc: Document = document): HTMLElement | null {
  const dialogs = doc.querySelectorAll<HTMLElement>('[role="dialog"]');
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

/** The panel's controls, in page order, the ones that can be seen. */
export function panelControls(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0
  );
}

function current(root: HTMLElement): HTMLElement | null {
  const active = root.ownerDocument.activeElement;
  return active instanceof HTMLElement && root.contains(active) && active !== root ? active : null;
}

function focusControl(root: HTMLElement, el: HTMLElement): void {
  for (const old of root.ownerDocument.querySelectorAll("[data-pad-focus]")) {
    old.removeAttribute("data-pad-focus");
  }
  el.setAttribute("data-pad-focus", "");
  el.focus({ preventScroll: true });
  el.scrollIntoView?.({ block: "nearest" });
}

/** Moves the focus `delta` controls on (wrapping); with none in focus, to the first (or last). */
export function moveFocus(root: HTMLElement, delta: 1 | -1): HTMLElement | null {
  const controls = panelControls(root);
  if (controls.length === 0) return null;
  const at = current(root);
  const i = at ? controls.indexOf(at) : -1;
  const next =
    i < 0
      ? controls[delta > 0 ? 0 : controls.length - 1]
      : controls[(i + delta + controls.length) % controls.length];
  focusControl(root, next);
  return next;
}

/** Sets a form control's value as typing would, so React's handlers see it. */
function setValue(el: HTMLInputElement | HTMLSelectElement, value: string, event: string): void {
  const proto =
    el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event(event, { bubbles: true }));
}

/**
 * Left or right: a slider steps, a list picks its previous or next value; any other control hands
 * the focus on, as down and up do.
 */
export function adjustFocus(root: HTMLElement, delta: 1 | -1): void {
  const at = current(root);
  if (at instanceof HTMLInputElement && at.type === "range") {
    const before = at.value;
    if (delta > 0) at.stepUp();
    else at.stepDown();
    const after = at.value;
    at.value = before;
    setValue(at, after, "input");
    return;
  }
  if (at instanceof HTMLSelectElement) {
    const i = Math.min(at.options.length - 1, Math.max(0, at.selectedIndex + delta));
    setValue(at, at.options[i].value, "change");
    return;
  }
  moveFocus(root, delta);
}

/** Confirm: clicks the control in focus; with none, focuses the first. */
export function confirmFocus(root: HTMLElement): void {
  const at = current(root);
  if (at) at.click();
  else moveFocus(root, 1);
}

/** Whether a key on this element is the browser's to handle (typing, sliders, lists). */
export function ownsArrowKeys(target: EventTarget | null): boolean {
  if (target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return !["checkbox", "radio", "button", "submit", "reset"].includes(target.type);
}

/** Whether Enter on this element already activates it (the browser clicks buttons and links). */
export function activatesOnEnter(target: EventTarget | null): boolean {
  // Not checkboxes: Enter doesn't toggle them, so confirm does
  return (
    target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement ||
    ownsArrowKeys(target)
  );
}
