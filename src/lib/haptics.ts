/**
 * A light tick under the finger for taps that change something.
 *
 * Android: the Vibration API. iPhone: Safari has no API, and since iOS 26.5 it
 * ignores script-triggered ticks, but a native <input switch> still ticks when
 * it's tapped directly. So on iPhone, `tick` lays an invisible switch over the
 * control: the finger toggles the switch (tick), and the click bubbles on to
 * the control underneath as usual.
 */

const coarse = () => globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator;

/** A tick for things that happen mid-gesture (a drag finding a stop). Android only. */
export function buzz(ms = 8): void {
  if (canVibrate()) navigator.vibrate(ms);
}

/** Attachment: `<button {@attach tick}>`. The element must be position: relative (or absolute). */
export function tick(element: HTMLElement): (() => void) | void {
  if (!coarse()) return;
  if (canVibrate()) {
    const onclick = () => buzz();
    element.addEventListener('click', onclick);
    return () => element.removeEventListener('click', onclick);
  }
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.className = 'haptic-switch';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  element.append(input);
  return () => input.remove();
}
