import { AudioPlayer, network } from "nsh";

/**
 * Non-blocking English word pronunciation helper built on NSH `AudioPlayer`.
 *
 * Uses Youdao's lightweight US-English dictionary pronunciation endpoint
 * (reliable and fast for Tianjin primary students), with strict timeouts and
 * completely silent fallback whenever offline, muted, or audio-unavailable.
 */

const PLAYBACK_TIMEOUT_MS = 4000;

function sanitizeForDict(raw: string): string {
  return raw
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .slice(0, 64);
}

class WordPronouncer {
  private enabled = true;
  private muted = false;
  private disposed = false;
  private activePlayer: AudioPlayer | null = null;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubs: Array<() => void> = [];
  private seq = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  isEnabled(): boolean {
    return this.enabled && !this.muted;
  }

  stop(): void {
    this.seq++;
    if (this.activeTimer !== null) {
      clearTimeout(this.activeTimer);
      this.activeTimer = null;
    }
    for (const unsub of this.unsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this.unsubs = [];
    if (this.activePlayer) {
      const p = this.activePlayer;
      this.activePlayer = null;
      try {
        p.pause();
      } catch {
        // ignore
      }
      try {
        p.dispose();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Speaks an English word/phrase without blocking UI or throwing offline.
   * Pass `force = true` for explicit speaker-button clicks (still respects mute).
   */
  speak(word: string, force = false): void {
    if (this.disposed || this.muted) return;
    if (!force && !this.enabled) return;

    const clean = sanitizeForDict(word);
    if (!clean) return;

    try {
      if (!network().online) return;
    } catch {
      // If network() isn't ready in a test host, still fail silently below.
    }

    this.stop();
    const mySeq = this.seq;
    const url = `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(clean)}&type=2`;

    try {
      const player = new AudioPlayer(url, { volume: 0.92, rate: 0.96, loop: false });
      this.activePlayer = player;

      const cleanupIfCurrent = () => {
        if (this.seq === mySeq) {
          this.stop();
        }
      };

      this.unsubs.push(
        player.on("end", cleanupIfCurrent),
        player.on("error", cleanupIfCurrent)
      );

      this.activeTimer = setTimeout(cleanupIfCurrent, PLAYBACK_TIMEOUT_MS);

      void player.play().catch(() => {
        cleanupIfCurrent();
      });
    } catch {
      // Offline / denied capability / headless test host — silently ignore.
      this.stop();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
  }
}

export const tts = new WordPronouncer();
