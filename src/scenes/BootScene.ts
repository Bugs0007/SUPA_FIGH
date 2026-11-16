import Phaser from 'phaser';
import { Art } from '../art';
import { EXTERNAL_SHEETS } from '../art/externalSheets';
import { lobbyFromHash } from './shareLink';

/** Bakes every procedural texture, then hands off to the title (or straight to a match). */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  /** Optional external hero sprite sheets (art/externalSheets.ts). Missing files fall back to procedural art. */
  preload(): void {
    for (const s of Object.values(EXTERNAL_SHEETS)) this.load.spritesheet(s.key, s.url, { frameWidth: s.frameW, frameHeight: s.frameH });
    this.load.on('loaderror', (f: { key: string }) => console.warn(`sprite sheet '${f.key}' not found: using procedural art`));
  }

  create(): void {
    Art.bakeShared(this);
    Art.tileset(this, 'arena');
    const params = new URLSearchParams(location.search);
    // ?trailer=1 goes straight to the clean trailer match (see src/trailer)
    const target = params.has('trailer') ? 'match' : params.get('scene');
    // a share link (#setup=...) opens straight into Match Setup with that setup loaded
    const shared = lobbyFromHash(location.hash);
    if (shared && !params.has('trailer')) {
      history.replaceState(null, '', location.pathname + location.search);
      this.scene.start('lobby', { shared });
      return;
    }
    const next = target && ['match', 'art', 'lobby', 'fighters', 'controls', 'creator', 'settings'].includes(target) ? target : 'title';
    // dev builds: wait for the dev tools (clip recorder / ?clip= replay) to load first
    const dev = this.registry.get('devReady') as Promise<unknown> | undefined;
    if (dev) {
      dev.then(
        () => this.scene.start(next),
        (e) => {
          console.error('dev tools failed to load', e);
          this.scene.start(next);
        },
      );
      return;
    }
    this.scene.start(next);
  }
}
