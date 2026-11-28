import { describe, expect, it } from 'vitest';
import { KeyboardController } from '../../src/input/controllers';
import { DEFAULT_KEYBOARD } from '../../src/input/bindings';
import { Keyboard } from '../../src/input/keyboard';
import { isTouchDevice } from '../../src/game/display';
import { padSide } from '../../src/input/touch';

describe('synthetic key presses (on-screen touch controls)', () => {
  it('drive a keyboard controller exactly like real keys', () => {
    const kb = new Keyboard();
    const c = new KeyboardController(kb, DEFAULT_KEYBOARD[0], 'P1');
    kb.press('KeyD');
    kb.press('KeyF');
    let i = c.poll();
    expect(i.moveX).toBe(1);
    expect(i.attack).toBe(true);
    kb.release('KeyD');
    kb.release('KeyF');
    kb.endFrame();
    i = c.poll();
    expect(i.moveX).toBe(0);
    expect(i.attack).toBe(false);
  });

  it('a tap shorter than a frame is still seen once, and is an edge for menus', () => {
    const kb = new Keyboard();
    kb.press('Enter');
    kb.release('Enter');
    expect(kb.justPressed('Enter')).toBe(true);
    expect(kb.held('Enter')).toBe(true); // latched until consumed
    kb.endFrame();
    expect(kb.justPressed('Enter')).toBe(false);
  });

  it('holding does not re-trigger the edge', () => {
    const kb = new Keyboard();
    kb.press('ArrowUp');
    kb.endFrame();
    kb.press('ArrowUp');
    expect(kb.justPressed('ArrowUp')).toBe(false);
  });
});

describe('touch detection', () => {
  it('is off in headless runs', () => {
    expect(isTouchDevice()).toBe(false);
  });
});

describe('left / right touch pad', () => {
  it('maps a thumb offset to the left or right half, with a dead middle', () => {
    expect(padSide(-30, 50)).toBe(0);
    expect(padSide(30, 50)).toBe(1);
    expect(padSide(2, 50)).toBe(-1);
    expect(padSide(-2, 50)).toBe(-1);
  });
});

describe('touch button layout', () => {
  it('keeps sizes in range and writes a transform only when moved or resized', async () => {
    const { clampSize, spotTransform, SIZE_MIN, SIZE_MAX } = await import('../../src/input/touch');
    expect(clampSize(5)).toBe(SIZE_MAX);
    expect(clampSize(0.1)).toBe(SIZE_MIN);
    expect(clampSize(1.04)).toBe(1);
    expect(spotTransform(undefined)).toBe('');
    expect(spotTransform({ x: 0, y: 0, s: 1 })).toBe('');
    expect(spotTransform({ x: -3.5, y: 2, s: 1.2 })).toBe('translate(-3.50vw,2.00vh) scale(1.2)');
  });
});
