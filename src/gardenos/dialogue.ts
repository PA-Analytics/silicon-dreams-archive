/**
 * Subtitle dialogue: one controller for every spoken line in the world (Vera in Reception, the island's voices).
 *
 * Rules it guarantees, so no caller has to:
 *  - advance(): the first press completes the line being typed, the next one moves to the following line.
 *  - skip(): ends the whole sequence at once, cancels typing and every pending timer, and calls onEnd exactly once.
 *  - cancel(): a scene change. Ends silently (onEnd sees 'cancelled'), never leaves a timer behind.
 *  - Rapid or repeated input can never fire onEnd twice or resurrect a finished sequence (per-sequence token).
 *  - pause()/resume(): a hidden tab freezes the auto-advance hold instead of skipping lines while nobody reads them.
 * The view and the clock are injected, so the whole state machine runs under the node test runner without a DOM.
 */
import { typeDelayMs } from './story.ts';

export interface DialogueLine {
  speaker: string;
  text: string;
  /** Rest after the line is fully shown before auto-advancing (ms). Defaults from the line length. */
  holdMs?: number;
}

export type DialogueEnd = 'done' | 'skipped' | 'cancelled';

export interface DialogueView {
  /** Paint the line: `shown` is the typed prefix of `full`; `done` once the whole line is visible. */
  render(speaker: string, shown: string, full: string, done: boolean, index: number, count: number): void;
  clear(): void;
  /** Optional voice: called for typed characters (the typing blips). */
  voice?(ch: string): void;
}

export interface DialogueClock {
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

export interface PlayOptions {
  onEnd?: (reason: DialogueEnd) => void;
  /** Auto-advance after each line's hold (default true). False waits for advance(). */
  auto?: boolean;
  /** Show the whole line at once (reduced motion, or a repeat). */
  instant?: boolean;
}

export interface DialogueController {
  play(lines: DialogueLine[], opts?: PlayOptions): void;
  /** Space / tap: complete typing, else next line, else end. Returns what happened. */
  advance(): 'completed' | 'next' | 'ended' | 'idle';
  /** Skip control: end the sequence now. Returns false when nothing was playing. */
  skip(): boolean;
  cancel(): void;
  pause(): void;
  resume(): void;
  readonly active: boolean;
  readonly typing: boolean;
  readonly index: number;
  readonly count: number;
}

/** Rest after a fully shown line: long enough to read twice at ~15 chars/s, never under 1.6 s. */
export const holdFor = (text: string): number => Math.max(1600, Math.min(5200, 900 + text.length * 38));

export const browserClock: DialogueClock = {
  set: (fn, ms) => window.setTimeout(fn, ms),
  clear: (id) => window.clearTimeout(id),
};

export function createDialogue(view: DialogueView, clock: DialogueClock = browserClock, reduceMotion = false): DialogueController {
  let lines: DialogueLine[] = [];
  let opts: PlayOptions = {};
  let idx = -1;
  let shownChars = 0;
  let typing = false;
  let timer = 0;
  let token = 0;
  let paused = false;
  let holdPending = false;

  const stop = () => { if (timer) clock.clear(timer); timer = 0; holdPending = false; };
  const line = () => lines[idx];
  const paint = () => { const l = line(); if (l) view.render(l.speaker, l.text.slice(0, shownChars), l.text, !typing, idx, lines.length); };

  const end = (reason: DialogueEnd) => {
    if (idx < 0) return;
    const cb = opts.onEnd;
    stop(); typing = false; idx = -1; lines = []; opts = {}; shownChars = 0; token++;
    view.clear();
    cb?.(reason);
  };

  const armHold = () => {
    stop();
    if (opts.auto === false) return;
    holdPending = true;
    if (paused) return;
    const my = token;
    timer = clock.set(() => { timer = 0; holdPending = false; if (my === token) next(); }, line()?.holdMs ?? holdFor(line()?.text ?? ''));
  };

  const finishTyping = () => {
    stop(); typing = false; shownChars = line()?.text.length ?? 0; paint(); armHold();
  };

  const typeStep = () => {
    const l = line(); if (!l) return;
    shownChars++;
    const ch = l.text[shownChars - 1] ?? '';
    if (/[\p{L}\p{N}]/u.test(ch) && shownChars % 2 === 1) view.voice?.(ch);
    if (shownChars >= l.text.length) { finishTyping(); return; }
    paint();
    const my = token;
    timer = clock.set(() => { timer = 0; if (my === token) typeStep(); }, typeDelayMs(ch));
  };

  const startLine = () => {
    stop();
    const l = line(); if (!l) { end('done'); return; }
    if (opts.instant || reduceMotion || l.text.length === 0) { finishTyping(); return; }
    shownChars = 0; typing = true; typeStep();
  };

  const next = () => {
    if (idx < 0) return;
    if (idx + 1 >= lines.length) { end('done'); return; }
    idx++; token++; startLine();
  };

  return {
    play(next, o = {}) {
      if (idx >= 0) end('cancelled');
      const clean = next.filter((l) => l.text.trim().length > 0);
      if (clean.length === 0) { o.onEnd?.('done'); return; }
      lines = clean; opts = o; idx = 0; token++;
      startLine();
    },
    advance() {
      if (idx < 0) return 'idle';
      if (typing) { finishTyping(); return 'completed'; }
      if (idx + 1 >= lines.length) { end('done'); return 'ended'; }
      next(); return 'next';
    },
    skip() { if (idx < 0) return false; end('skipped'); return true; },
    cancel() { end('cancelled'); },
    pause() {
      if (paused) return;
      paused = true;
      // Typing may finish while hidden; only the hold (the part that would skip unread text) waits.
      if (holdPending && timer) { clock.clear(timer); timer = 0; }
    },
    resume() {
      if (!paused) return;
      paused = false;
      if (idx >= 0 && holdPending && !timer && !typing) armHold();
    },
    get active() { return idx >= 0; },
    get typing() { return typing; },
    get index() { return idx; },
    get count() { return lines.length; },
  };
}
