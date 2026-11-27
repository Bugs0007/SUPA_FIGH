import { inputDevice } from './devices';

// Keyboard state tracked by physical key (event.code), independent of layout and NumLock.
// Taps shorter than a frame are latched so the sim always sees at least one "held" tick.

export class Keyboard {
  private down = new Set<string>();
  private latched = new Set<string>();
  private pressedThisFrame = new Set<string>();
  /** printable characters typed since the last endFrame() (name entry; respects the keyboard layout) */
  typed: string[] = [];
  /** codes whose browser default (scrolling, etc.) we suppress */
  gameKeys = new Set<string>();
  private attached = false;
  /** an HTML overlay (feedback form) owns the keyboard: the game sees no keys and blocks no browser defaults */
  private suspended = false;

  attach(target: Window = window): void {
    if (this.attached) return;
    this.attached = true;
    target.addEventListener('keydown', (e) => {
      if (this.suspended) return;
      inputDevice.note('keyboard');
      if (!e.repeat) {
        this.latched.add(e.code);
        this.pressedThisFrame.add(e.code);
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) this.typed.push(e.key);
      this.down.add(e.code);
      if (this.gameKeys.has(e.code) || e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });
    target.addEventListener('blur', () => this.reset());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset();
    });
  }

  /** Synthetic key down / up for the on-screen touch controls: indistinguishable from the real thing. */
  press(code: string): void {
    if (this.suspended) return;
    if (!this.down.has(code)) {
      this.latched.add(code);
      this.pressedThisFrame.add(code);
    }
    this.down.add(code);
  }

  release(code: string): void {
    this.down.delete(code);
  }

  /** on = the game ignores all keys (and forgets held ones) until suspend(false) */
  suspend(on: boolean): void {
    this.suspended = on;
    this.reset();
  }

  reset(): void {
    this.down.clear();
    this.latched.clear();
    this.pressedThisFrame.clear();
    this.typed.length = 0;
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  /** held now, or tapped since the last consume() of that code */
  held(code: string): boolean {
    return this.down.has(code) || this.latched.has(code);
  }

  consume(code: string): void {
    this.latched.delete(code);
  }

  /** edge: pressed since the last endFrame() (for menus) */
  justPressed(code: string): boolean {
    return this.pressedThisFrame.has(code);
  }

  /** first key pressed this frame (rebinding capture) */
  firstJustPressed(): string | null {
    for (const c of this.pressedThisFrame) return c;
    return null;
  }

  anyJustPressed(): boolean {
    return this.pressedThisFrame.size > 0;
  }

  endFrame(): void {
    this.pressedThisFrame.clear();
    this.typed.length = 0;
  }
}

export const keyboard = new Keyboard();
