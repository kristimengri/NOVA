import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { A11yModule } from '@angular/cdk/a11y';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Editor, Workspace } from '../core/workspace';
import { Dates } from '../core/dates';
import { Timer } from '../core/timer';
import { Icon, Glyph, Modal } from '../shared/ui';
import { RecordEditor } from '../shared/editor';

const sections = [
  {
    name: 'Workspace',
    items: [
      ['dashboard', 'Today'],
      ['tasks', 'Tasks'],
      ['projects', 'Projects'],
      ['calendar', 'Calendar'],
      ['knowledge', 'Knowledge'],
    ],
  },
  {
    name: 'Personal',
    items: [
      ['goals', 'Goals'],
      ['habits', 'Habits'],
      ['focus', 'Focus'],
      ['analytics', 'Analytics'],
    ],
  },
  {
    name: 'Tools',
    items: [
      ['assistant', 'Assistant'],
      ['automations', 'Automations'],
      ['notifications', 'Notifications'],
    ],
  },
] as const;
type Command = { label: string; icon: Glyph; action: () => void };

@Component({
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    Icon,
    Modal,
    ReactiveFormsModule,
    A11yModule,
    MatProgressBarModule,
    RecordEditor,
  ],
  providers: [Workspace, Editor, Dates, Timer],
  templateUrl: './shell.html',
})
export class Shell {
  readonly w = inject(Workspace);
  readonly timer = inject(Timer);
  readonly editor = inject(Editor);
  private router = inject(Router);
  readonly sections = sections;
  readonly mobile = signal(false);
  readonly compact = signal(false);
  readonly palette = signal(false);
  readonly search = new FormControl('', { nonNullable: true });
  readonly query = toSignal(this.search.valueChanges, { initialValue: '' });
  readonly current = signal(0);
  readonly commands = computed(() => {
    const q = this.query().trim().toLowerCase();
    const commands: Command[] = [
      { label: 'New task', icon: 'plus', action: () => this.editor.open('tasks') },
      { label: 'New project', icon: 'plus', action: () => this.editor.open('projects') },
      { label: 'New note', icon: 'plus', action: () => this.editor.open('notes') },
      { label: 'New event', icon: 'plus', action: () => this.editor.open('events') },
      ...sections.flatMap((section) =>
        section.items.map(([icon, label]) => ({
          icon,
          label,
          action: () => this.router.navigateByUrl('/' + icon),
        })),
      ),
      { label: 'Settings', icon: 'settings', action: () => this.router.navigateByUrl('/settings') },
    ];
    if (q)
      for (const key of ['tasks', 'projects', 'notes', 'goals'] as const) {
        for (const item of this.w.list(key))
          if (item.title.toLowerCase().includes(q)) {
            commands.push({
              label: item.title,
              icon: key === 'notes' ? 'knowledge' : key,
              action: () => this.editor.open(key, item),
            });
          }
      }
    return commands.filter((c) => c.label.toLowerCase().includes(q)).slice(0, 40);
  });
  constructor() {
    this.w.connect();
  }
  openSearch() {
    this.mobile.set(false);
    this.w.load('tasks', 'projects', 'notes', 'goals');
    this.search.reset();
    this.current.set(0);
    this.palette.set(true);
  }
  choose(command?: Command) {
    if (!command) return;
    this.palette.set(false);
    command.action();
  }
  move(event: Event, step: number) {
    event.preventDefault();
    const n = this.commands().length;
    this.current.update((i) => (n ? (i + n + step) % n : 0));
    document.getElementById('option-' + this.current())?.scrollIntoView({ block: 'nearest' });
  }
  @HostListener('document:keydown', ['$event'])
  key(event: KeyboardEvent) {
    if (this.editor.draft()) return;
    if (event.key === 'Escape') this.mobile.set(false);
    if (document.querySelector('dialog[open]')) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openSearch();
    }
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('input,textarea,select,[contenteditable]')
    )
      return;
    if (event.key === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.editor.open('tasks');
    }
  }
}
