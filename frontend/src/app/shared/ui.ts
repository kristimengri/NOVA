import { Component, DestroyRef, ElementRef, inject, input, output, viewChild } from '@angular/core';
import {
  LucideDynamicIcon,
  LucideLayoutDashboard,
  LucideListChecks,
  LucideLayers,
  LucideCalendarDays,
  LucideNotebookPen,
  LucideTarget,
  LucideFlame,
  LucideTimer,
  LucideChartNoAxesCombined,
  LucideWorkflow,
  LucideBell,
  LucideSettings2,
  LucideSparkles,
  LucideLogOut,
  LucideSearch,
  LucideMenu,
  LucideX,
  LucidePlus,
  LucideArrowRight,
  LucideChevronLeft,
  LucideChevronRight,
  LucidePencil,
  LucideTrash2,
  LucideCircle,
  LucideCircleCheck,
  LucideArchive,
  LucideSun,
  LucideMoon,
  LucideArrowUp,
  LucidePlay,
  LucidePause,
  LucideRotateCcw,
  LucideStar,
  LucidePaperclip,
  LucideInbox,
  LucideClock3,
  LucideFolder,
  LucideCheck,
  LucidePanelLeft,
  LucideSlidersHorizontal,
  LucideActivity,
  LucideMessageSquare,
  LucideListFilter,
  LucideSquare,
} from '@lucide/angular';

const icons = {
  dashboard: LucideLayoutDashboard,
  tasks: LucideListChecks,
  projects: LucideLayers,
  calendar: LucideCalendarDays,
  knowledge: LucideNotebookPen,
  goals: LucideTarget,
  habits: LucideFlame,
  focus: LucideTimer,
  analytics: LucideChartNoAxesCombined,
  automations: LucideWorkflow,
  notifications: LucideBell,
  settings: LucideSettings2,
  assistant: LucideSparkles,
  logout: LucideLogOut,
  search: LucideSearch,
  menu: LucideMenu,
  x: LucideX,
  plus: LucidePlus,
  arrow: LucideArrowRight,
  prev: LucideChevronLeft,
  next: LucideChevronRight,
  edit: LucidePencil,
  delete: LucideTrash2,
  circle: LucideCircle,
  done: LucideCircleCheck,
  archive: LucideArchive,
  sun: LucideSun,
  moon: LucideMoon,
  send: LucideArrowUp,
  play: LucidePlay,
  pause: LucidePause,
  reset: LucideRotateCcw,
  star: LucideStar,
  file: LucidePaperclip,
  inbox: LucideInbox,
  clock: LucideClock3,
  folder: LucideFolder,
  check: LucideCheck,
  panel: LucidePanelLeft,
  customize: LucideSlidersHorizontal,
  activity: LucideActivity,
  chat: LucideMessageSquare,
  filter: LucideListFilter,
  stop: LucideSquare,
};
export type Glyph = keyof typeof icons;

@Component({
  selector: 'n-icon',
  imports: [LucideDynamicIcon],
  template: `<svg [lucideIcon]="icons[name()]" [size]="size()" strokeWidth="1.8"></svg>`,
  host: { 'aria-hidden': 'true' },
})
export class Icon {
  readonly icons = icons;
  name = input.required<Glyph>();
  size = input(18);
}

@Component({
  selector: 'n-empty',
  imports: [Icon],
  template: `<div class="empty">
    <n-icon [name]="icon()" [size]="23" /><strong>{{ title() }}</strong>
    @if (hint()) {
      <span>{{ hint() }}</span>
    }
    <ng-content />
  </div>`,
})
export class Empty {
  icon = input<Glyph>('inbox');
  title = input.required<string>();
  hint = input('');
}

@Component({
  selector: 'n-modal',
  imports: [Icon],
  template: `<dialog
    #dialog
    [attr.aria-label]="title()"
    (cancel)="$event.preventDefault(); dismiss.emit()"
  >
    <header class="row between">
      <h2>{{ title() }}</h2>
      <button type="button" aria-label="Close" class="icon" (click)="dismiss.emit()">
        <n-icon name="x" />
      </button>
    </header>
    <ng-content />
  </dialog>`,
})
export class Modal {
  readonly title = input.required<string>();
  readonly dismiss = output<void>();
  private dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private destroy = inject(DestroyRef);
  ngAfterViewInit() {
    const dialog = this.dialog().nativeElement;
    dialog.showModal();
    this.destroy.onDestroy(() => dialog.close());
  }
}
