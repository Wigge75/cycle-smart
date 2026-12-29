// Hält im Browser den Bildschirm an. Der Browser gibt die Sperre von selbst auf, sobald die Seite verdeckt ist,
// deshalb fragt die App regelmäßig und beim Zurückkommen neu.
interface Lock extends EventTarget { release(): Promise<void> }
export interface WakeLockSource { request(type: 'screen'): Promise<Lock> }

const AGAIN_MS = 5000;

export class ScreenLock {
  /** Warum der Bildschirm gerade ausgehen kann, sonst `null`. */
  problem: string | null = null;
  private readonly source: WakeLockSource | undefined;
  private readonly visible: () => boolean;
  private readonly log: (text: string) => void;
  private wanted = false;
  private asking = false;
  private lock: Lock | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(source: WakeLockSource | undefined, visible: () => boolean, log: (text: string) => void) { this.source = source; this.visible = visible; this.log = log; }

  set(on: boolean) {
    this.wanted = on;
    clearInterval(this.timer);
    if (on) { this.timer = setInterval(() => void this.refresh(), AGAIN_MS); void this.refresh(); return; }
    const { lock } = this;
    this.lock = null; this.problem = null;
    lock?.release().catch(() => {});
  }
  /** Fordert die Sperre an, falls sie fehlt. */
  async refresh() {
    if (!this.wanted || this.lock || this.asking || !this.visible()) return;
    this.asking = true;
    try {
      if (!this.source) throw new Error('kann dieser Browser nicht');
      const lock = await this.source.request('screen');
      if (!this.wanted) { lock.release().catch(() => {}); return; }
      this.lock = lock; this.problem = null;
      lock.addEventListener('release', () => { if (this.lock === lock) this.lock = null; });
    } catch (e) {
      const problem = (e as Error | null)?.message || 'ohne Angabe';
      if (this.wanted && problem !== this.problem) { this.problem = problem; this.log(`Bildschirm wach halten: ${problem}`); }
    } finally { this.asking = false; }
  }
}
