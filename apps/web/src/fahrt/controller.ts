// Verbindet den Ablauf der Fahrt mit den Geräten: Messwerte hinein, Zielwatt hinaus.
// Kennt nur die Schnittstelle, nicht den Simulator.
import type { HeartRateMonitor, Trainer } from '@cycling/bluetooth';
import type { Ride } from '@cycling/core';
import type { RideRecorder } from '../speicher/archive.ts';

export type Question = 'end' | 'discard' | null;
export type VoiceCommand = 'up' | 'down' | 'pause' | 'resume';
/** Ein ausgeführter Sprachbefehl. `limit`: Der Wert war schon an der Grenze. */
export interface Spoken { command: VoiceCommand; limit: boolean }

export class RideController {
  readonly ride: Ride;
  readonly trainer: Trainer;
  readonly heartRate: HeartRateMonitor;
  question: Question = null;
  readonly recorder: RideRecorder | null;
  private readonly now: () => number;
  private version = 0;
  private listeners = new Set<() => void>();
  private stop: (() => void)[];
  /** Zuletzt gesendetes Ziel; `undefined` heißt: neu senden. */
  private sent: number | null | undefined;
  /** Nach einem abgelehnten Befehl kurz warten, statt ihn viermal je Sekunde zu wiederholen. */
  private retryAt = 0;

  constructor(ride: Ride, devices: { trainer: Trainer; heartRate: HeartRateMonitor }, now: () => number, recorder: RideRecorder | null = null) {
    this.ride = ride;
    this.trainer = devices.trainer;
    this.heartRate = devices.heartRate;
    this.now = now;
    this.recorder = recorder;
    if (!this.connected) ride.connectionLost(now());
    this.stop = [
      this.trainer.onData((d) => { ride.measure(d); this.sendTarget(); recorder?.update(ride); }),
      this.heartRate.onData((d) => ride.measureHeartRate(d.at, d.bpm)),
      this.heartRate.onRaw((d) => recorder?.belt(d)),
      this.trainer.onState(() => {
        this.sent = undefined; this.retryAt = 0;
        if (this.connected) ride.connectionBack(now()); else ride.connectionLost(now());
        this.changed();
      }),
    ];
    this.sendTarget();
  }

  get connected() { return this.trainer.state === 'connected'; }

  /** Regelmäßig aufrufen. Wie oft, ist für das Ergebnis egal. */
  tick = () => { this.ride.advance(this.now()); this.changed(); };

  togglePause() {
    if (this.question || !this.connected || this.ride.has('ready') || this.ride.done) return;
    if (this.ride.running) this.ride.pause(this.now()); else this.ride.resume(this.now());
    this.changed();
  }
  /** Ein Schritt am Plus oder Minus: klein 1 % oder 5 W, groß 5 % oder 20 W. */
  adjust(direction: 1 | -1, big = false) {
    if (!this.ride.running) return;
    this.ride.advance(this.now());
    if (!this.ride.free) this.ride.setIntensity(this.ride.intensity + (direction * (big ? 5 : 1)) / 100);
    else this.ride.setFreeWatts(this.ride.freeWatts + direction * (big ? 20 : 5));
    this.changed();
  }
  /** Sprachbefehl. `null`, wenn er gerade nicht passt. „Weiter“ beendet nur eine gewollte Pause, sonst genügt Lostreten. */
  command(command: VoiceCommand): Spoken | null {
    const { ride } = this;
    if (this.question || !this.connected || !(command === 'resume' ? ride.has('user') : ride.running)) return null;
    if (command === 'pause' || command === 'resume') { this.togglePause(); return { command, limit: false }; }
    const value = () => (ride.free ? ride.freeWatts : ride.intensity), before = value();
    this.adjust(command === 'up' ? 1 : -1, true);
    return { command, limit: value() === before };
  }
  ask(question: Question) {
    this.question = question;
    if (question) this.ride.ask(this.now()); else this.ride.cancelAsk(this.now());
    this.changed();
  }
  continueFree() { this.ride.continueFree(this.now()); this.changed(); }
  reconnect() { this.trainer.connect().catch(() => {}); }

  /** Die Seite verschwindet oder ist wieder da. Nur aufrufen, wo sie dabei keine Werte bekommt. */
  setVisible(visible: boolean) {
    if (visible) this.ride.comeBack(this.now()); else this.ride.leave(this.now());
    this.changed();
  }

  close() {
    this.stop.forEach((s) => s());
    if (this.connected) this.trainer.release().catch(() => {});
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getVersion = () => this.version;

  private changed() { this.sendTarget(); this.recorder?.update(this.ride); this.version++; this.listeners.forEach((l) => l()); }

  private sendTarget() {
    if (!this.connected) return;
    // Die Grenze aus dem Profil gilt hier noch einmal, egal wie das Ziel zustande kam
    const target = this.ride.running ? Math.min(this.ride.maxWatts, this.ride.target) : null;
    if (target === this.sent || (this.now() < this.retryAt && target !== null)) return;
    this.sent = target;
    (target === null ? this.trainer.release() : this.trainer.setTargetPower(target)).catch(() => { if (this.sent === target) this.sent = undefined; this.retryAt = this.now() + 1000; });
  }
}
