import type { Unsubscribe } from './types.ts';

export class Emitter<T> {
  private listeners = new Set<(value: T) => void>();
  on(listener: (value: T) => void): Unsubscribe { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  emit(value: T) { for (const l of [...this.listeners]) l(value); }
}
