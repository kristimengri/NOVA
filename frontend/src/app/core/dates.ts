import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';
import { Identity, localZone } from './identity';

export function shift(day: string, n: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().slice(0, 10);
}
export function monday(day: string) {
  return shift(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
}
export function days(start: string, length: number) {
  return Array.from({ length }, (_, i) => shift(start, i));
}
export function label(
  day: string,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) {
  return new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}

const formatters = new Map<string, Intl.DateTimeFormat>();
export function wallTime(instant: string | number, zone: string) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(zone, formatter);
  }
  return formatter.format(new Date(instant)).replace(' ', 'T');
}
export function instant(value: string, zone: string) {
  if (!value) return null;
  const target = Date.parse(value + 'Z');
  let result = target;
  // Re-evaluate the offset on the target date, including DST boundaries.
  for (let i = 0; i < 3; i++) {
    const local = wallTime(result, zone);
    if (local === value) return new Date(result).toISOString();
    result += target - Date.parse(local + 'Z');
  }
  throw new Error(`That time does not exist in ${zone}. Choose another time.`);
}

@Injectable()
export class Dates {
  private identity = inject(Identity);
  private tick = toSignal(timer(0, 30000));
  readonly zone = computed(() => this.identity.user()?.zone ?? localZone);
  readonly today = computed(() => {
    this.tick();
    return this.day(Date.now());
  });
  readonly week = computed(() => days(monday(this.today()), 7));
  local = (value: string | number | null) => (value == null ? '' : wallTime(value, this.zone()));
  day = (value: string | number | null) => this.local(value).slice(0, 10);
  time = (value: string) => this.local(value).slice(11);
  stamp = (value: string) => label(this.day(value)) + ' · ' + this.time(value);
  instant = (value: string) => instant(value, this.zone());
  label = label;
}
