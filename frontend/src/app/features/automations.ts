import { Component, inject } from '@angular/core';
import { Editor, Workspace } from '../core/workspace';
import { Automation, actions, triggers } from '../core/models';
import { Empty, Icon } from '../shared/ui';

@Component({
  imports: [Icon, Empty],
  template: `
    <div class="page-head">
      <div>
        <h1>Automations</h1>
        <p>Connect a trigger, a condition and an action.</p>
      </div>
      <button class="primary" (click)="editor.open('automations')">
        <n-icon name="plus" />New rule
      </button>
    </div>
    <div class="columns">
      <section class="stack roomy">
        @for (rule of w.list('automations'); track rule.id) {
          <article class="card stack roomy">
            <div class="row between">
              <h2 class="grow">{{ rule.title }}</h2>
              <button
                class="tiny"
                [class.positive]="rule.enabled"
                [disabled]="w.busy(rule.id)"
                [attr.aria-pressed]="rule.enabled"
                (click)="toggle(rule)"
              >
                {{ rule.enabled ? 'Enabled' : 'Paused' }}
              </button>
              <button
                class="icon"
                [attr.aria-label]="'Edit ' + rule.title"
                (click)="editor.open('automations', rule)"
              >
                <n-icon name="edit" />
              </button>
            </div>
            <div class="row wrap">
              <span class="tag medium">{{ triggers[rule.trigger] }}</span><n-icon name="arrow" />
              <span class="tag">{{
                rule.condition === 'high' ? 'High priority' : 'Always'
              }}</span><n-icon name="arrow" />
              <span class="tag positive">{{ actions[rule.action] }}</span>
            </div>
          </article>
        } @empty {
          @if (w.ready('automations')) {
            <div class="card">
              <n-empty
                icon="automations"
                title="No rules yet"
                hint="Start with a notification when a task becomes overdue."
              />
            </div>
          }
        }
      </section>
      <section class="card">
        <div class="card-head">
          <h2>Execution history</h2>
          <button class="icon" aria-label="Refresh history" (click)="w.refresh('executions')">
            <n-icon name="reset" />
          </button>
        </div>
        @for (run of w.list('executions'); track run.id) {
          <div class="stack tight list-item">
            <strong>{{ run.title }}</strong>
            <p class="muted">{{ run.detail }}</p>
            <small>{{ w.date.stamp(run.createdAt) }} · {{ run.status }}</small>
          </div>
        } @empty {
          @if (w.ready('executions')) {
            <n-empty icon="activity" title="No rule runs yet" />
          }
        }
      </section>
    </div>
  `,
})
export class Automations {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly actions = actions;
  readonly triggers = triggers;
  constructor() {
    this.w.load('automations');
    this.w.refresh('executions');
  }
  toggle(rule: Automation) {
    const { id, createdAt, ...fields } = rule;
    void this.w.run(id, () =>
      this.w.save('automations', { ...fields, enabled: !fields.enabled }, id),
    );
  }
}
