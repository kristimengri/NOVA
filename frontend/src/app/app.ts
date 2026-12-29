import { Component, inject } from '@angular/core';
import { Feedback } from './core/identity';
import { RouterOutlet } from '@angular/router';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  template: `
    <router-outlet />
    @if (feedback.message(); as text) {
      <button class="toast" role="status" (click)="feedback.message.set('')">
        {{ text }} <span>×</span>
      </button>
    }
  `,
})
export class App {
  protected readonly feedback = inject(Feedback);
}
