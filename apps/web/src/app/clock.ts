// Uhr mit Zeitraffer. Fahrt und Simulator lesen nur diese Uhr. In der echten App bleibt das Tempo bei 1.
export class Clock {
  private realBase = Date.now();
  private base = Date.now();
  private factor = 1;
  private readonly real: () => number;
  constructor(real: () => number = Date.now) { this.real = real; this.realBase = this.base = real(); }
  get speed() { return this.factor; }
  set speed(factor: number) { this.base = this.now(); this.realBase = this.real(); this.factor = factor; }
  now = () => Math.round(this.base + (this.real() - this.realBase) * this.factor);
}
