import { Component, computed, inject, input } from '@angular/core';
import { Measure, Reports } from '../core/reports';

@Component({
  selector: 'n-trend',
  template: `
    <figure class="bars" [attr.aria-label]="caption()">
      @for (d of report.weekly(); track d.day) {
        <div
          class="bar-col"
          [class.current]="d.day === report.w.date.today()"
          [title]="d.day + ' · ' + d[measure()]"
        >
          <small>{{ d[measure()] }}</small>
          <div class="bar"><i [style.height.%]="(100 * d[measure()]) / max()"></i></div>
          <small>{{ d.name }}</small>
        </div>
      }
    </figure>
  `,
  styles: `
    .bars {
      margin-top: 16px;
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 10px;
    }
    .bar-col {
      display: grid;
      place-items: center;
      gap: 8px;
    }
    .bar {
      height: 94px;
      background: var(--raised);
      width: 66%;
      max-width: 42px;
      display: flex;
      align-items: end;
      border-radius: 6px;
      overflow: hidden;
    }
    .bar i {
      display: block;
      width: 100%;
      background: var(--blue);
      border-radius: 6px;
    }
    .current .bar i {
      background: var(--button);
    }
    .current small {
      color: var(--accent);
      font-weight: 750;
    }
  `,
})
export class Trend {
  readonly report = inject(Reports);
  readonly measure = input<Measure>('tasks');
  readonly caption = input('Completed tasks by day');
  readonly max = computed(() =>
    Math.max(1, ...this.report.weekly().map((row) => row[this.measure()])),
  );
}
