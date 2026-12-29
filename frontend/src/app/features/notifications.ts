import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Workspace } from '../core/workspace';
import { Empty, Icon } from '../shared/ui';

@Component({
  imports: [RouterLink, Empty, Icon],
  template: `
    <div class="page-head">
      <div>
        <h1>Notifications</h1>
        <p>Reminders, deadlines and workspace updates.</p>
      </div>
      <a routerLink="/settings" class="btn"><n-icon name="settings" />Preferences</a>
    </div>
    <div class="tools">
      <div class="tabs grow">
        <button [class.selected]="!unread()" (click)="unread.set(false)">All</button>
        <button [class.selected]="unread()" (click)="unread.set(true)">
          Unread · {{ w.unread() }}
        </button>
      </div>
      <button class="icon" aria-label="Refresh notifications" (click)="w.refresh('notifications')">
        <n-icon name="reset" />
      </button>
    </div>
    <div class="card">
      @for (n of visible(); track n.id) {
        <article class="list-item stack">
          <div class="row wrap">
            @if (!n.read) {
              <i class="dot"></i>
            }
            <h3 class="grow" [class.muted]="n.read">{{ n.title }}</h3>
            <button class="tiny" [disabled]="w.busy(n.id)" (click)="mark(n.id, !n.read)">
              Mark {{ n.read ? 'unread' : 'read' }}
            </button>
          </div>
          <p class="pre muted">{{ n.body }}</p>
          <small>{{ w.date.stamp(n.createdAt) }}</small>
        </article>
      } @empty {
        @if (w.ready('notifications')) {
          <n-empty
            icon="notifications"
            title="You’re all caught up"
            hint="Updates will appear here as they arrive."
          />
        }
      }
    </div>
  `,
})
export class Notifications {
  readonly w = inject(Workspace);
  readonly unread = signal(false);
  readonly visible = computed(() =>
    this.w.list('notifications').filter((n) => !this.unread() || !n.read),
  );
  constructor() {
    this.w.refresh('notifications');
  }
  mark(id: string, read: boolean) {
    void this.w.run(id, () => this.w.mark(id, read));
  }
}
