/**
 * Holds a downloaded app update until applying it (a reload) can't lose
 * anything: photos live only in memory, so never while a carousel is open.
 *
 *   ready() ──▶ pending ──poke() while idle──▶ apply()   (once)
 */
export class UpdateGate {
  #pending = false;
  #isIdle: () => boolean;
  #apply: () => void;

  constructor(isIdle: () => boolean, apply: () => void) {
    this.#isIdle = isIdle;
    this.#apply = apply;
  }

  /** A new version is waiting. */
  ready(): void {
    this.#pending = true;
    this.poke();
  }

  /** Something changed that may have made the app idle. */
  poke(): void {
    if (!this.#pending || !this.#isIdle()) return;
    this.#pending = false;
    this.#apply();
  }
}
