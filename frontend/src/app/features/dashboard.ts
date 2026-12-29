import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Editor, Workspace } from '../core/workspace';
import { Reports } from '../core/reports';
import { Empty, Icon, Modal } from '../shared/ui';
import { TimerWidget } from '../shared/timer-widget';
import { TaskRow } from '../shared/task-row';
import { Trend } from '../shared/trend';
import { failure } from '../core/identity';
import { Chat } from '../core/chat';

const widgets = {
  stats: 'Task statistics',
  priorities: 'Today’s priorities',
  calendar: 'Calendar preview',
  week: 'Weekly progress',
  deadlines: 'Upcoming deadlines',
  projects: 'Active projects',
  goals: 'Goal progress',
  focus: 'Focus timer',
  assistant: 'Next up / AI insights',
  activity: 'Recent activity',
};

@Component({
  imports: [RouterLink, Empty, Icon, Modal, TimerWidget, TaskRow, Trend],
  providers: [Reports, Chat],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  readonly w = inject(Workspace);
  readonly editor = inject(Editor);
  readonly r = inject(Reports);
  readonly date = this.w.date;
  readonly widgets = Object.entries(widgets);
  readonly hidden = signal<string[] | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly insight = signal('');
  readonly insightBusy = signal(false);
  readonly insightError = signal('');
  readonly conversation = signal('');
  private readonly chat = inject(Chat);
  private readonly abort = new AbortController();
  readonly greeting = computed(() => {
    const hour = Number(this.date.local(Date.now()).slice(11, 13));
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  });
  readonly name = computed(() => this.w.user()?.name.trim().split(/\s+/)[0]);
  readonly headline = computed(() => {
    const n = this.r.priorities().length;
    return n
      ? `${n} ${n === 1 ? 'task needs' : 'tasks need'} your attention.`
      : 'Your list is clear for today.';
  });
  constructor() {
    inject(DestroyRef).onDestroy(() => this.abort.abort());
    this.w.load('tasks', 'completions', 'projects', 'events', 'activity', 'goals', 'focus');
  }
  async planDay() {
    if (this.insightBusy() || !this.w.user()?.aiEnabled) return;
    this.insightBusy.set(true);
    this.insightError.set('');
    this.insight.set('');
    this.conversation.set('');
    try {
      const prompt = 'Plan my day in three short lines based on my schedule and task deadlines.';
      for await (const event of this.chat.send(null, prompt, this.abort.signal)) {
        if (event.kind === 'thread') this.conversation.set(event.id);
        if (event.kind === 'token') this.insight.update((value) => value + event.text);
      }
    } catch (error) {
      if (!this.abort.signal.aborted) {
        this.insight.set('');
        this.insightError.set(failure(error));
      }
    } finally {
      this.insightBusy.set(false);
    }
  }
  show(key: keyof typeof widgets) {
    return !this.w.user()?.widgets.includes(key);
  }
  customize() {
    this.error.set('');
    this.hidden.set([...(this.w.user()?.widgets ?? [])]);
  }
  toggle(key: string) {
    this.hidden.update((s) =>
      s?.includes(key) ? s.filter((k) => k !== key) : [...(s ?? []), key],
    );
  }
  async save() {
    this.busy.set(true);
    try {
      await this.w.identity.save({ widgets: this.hidden() ?? [] });
      this.hidden.set(null);
    } catch (error) {
      this.error.set(failure(error));
    } finally {
      this.busy.set(false);
    }
  }
}
