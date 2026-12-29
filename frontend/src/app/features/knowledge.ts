import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Editor, Workspace } from '../core/workspace';
import { Note } from '../core/models';
import { Empty, Icon } from '../shared/ui';

@Component({
  imports: [Empty, Icon, ReactiveFormsModule, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <h1>Knowledge</h1>
        <p>Notes, documents and ideas, connected.</p>
      </div>
      <div class="row wrap">
        <button (click)="editor.open('folders')"><n-icon name="folder" />New folder</button>
        <button
          class="primary"
          (click)="editor.open('notes', undefined, { folderId: currentFolder()?.id || null })"
        >
          <n-icon name="plus" />New note
        </button>
      </div>
    </div>
    <div class="tools">
      <div class="tabs grow">
        @for (tab of ['All notes', 'Favorites', 'Archive']; track tab) {
          <button [class.selected]="section() === tab" (click)="section.set(tab); id.set('')">
            {{ tab }}
          </button>
        }
      </div>
      <select
        #folderMenu
        aria-label="Folder"
        [value]="folder()"
        (change)="folder.set(folderMenu.value); id.set('')"
      >
        <option value="">All folders</option>
        @for (f of w.list('folders'); track f.id) {
          <option [value]="f.id">{{ f.title }}</option>
        }
      </select>
      @if (currentFolder(); as f) {
        <button class="icon" aria-label="Edit folder" (click)="editor.open('folders', f)">
          <n-icon name="edit" />
        </button>
      }
      <input
        type="search"
        aria-label="Search notes"
        [formControl]="search"
        (input)="id.set('')"
        placeholder="Find text, types or tags"
      />
    </div>
    @if (selected(); as n) {
      <section class="card stack roomy">
        <div class="row wrap">
          <span class="tag">{{ n.kind }}</span>
          <h2 class="grow">{{ n.title }}</h2>
          <button (click)="editor.open('notes', n)">Edit note</button>
          <button class="icon" aria-label="Close note" (click)="id.set('')">
            <n-icon name="x" />
          </button>
        </div>
        <div class="note" [innerHTML]="n.body"></div>
        <div class="row wrap">
          <a class="btn" routerLink="/assistant" [queryParams]="{ note: n.id, prompt: 'summary' }"
            ><n-icon name="assistant" />Summarize</a
          >
          <a class="btn" routerLink="/assistant" [queryParams]="{ note: n.id, prompt: 'category' }"
            >Suggest categories</a
          >
          <span class="muted">{{ w.project(n.projectId)?.title }}</span>
        </div>
        @if (related().length) {
          <div class="divider row wrap">
            <strong>Related</strong>
            @for (r of related(); track r.id) {
              <button class="tiny" (click)="id.set(r.id)">{{ r.title }}</button>
            }
          </div>
        }
      </section>
    } @else {
      <div class="grid">
        @for (n of visible(); track n.id) {
          <article class="card stack">
            <div class="row between">
              <span class="tag">{{ n.kind }}</span><small class="grow truncate">{{
                w.project(n.projectId)?.title
              }}</small>
              <button
                class="icon"
                [class.accent]="n.favorite"
                [attr.aria-label]="n.favorite ? 'Remove favorite' : 'Favorite'"
                [disabled]="w.busy(n.id)"
                (click)="star(n)"
              >
                <n-icon name="star" />
              </button>
            </div>
            <h2>
              <button class="link" (click)="id.set(n.id)">{{ n.title }}</button>
            </h2>
            <p class="excerpt muted">{{ text(n.body) }}</p>
            <div class="row wrap">
              @for (tag of n.tags; track tag) {
                <span class="tag">#{{ tag }}</span>
              }
            </div>
            <div class="row between">
              <small>{{ w.date.stamp(n.createdAt) }}</small>
              <button
                class="icon"
                [attr.aria-label]="'Edit ' + n.title"
                (click)="editor.open('notes', n)"
              >
                <n-icon name="edit" />
              </button>
            </div>
          </article>
        } @empty {
          @if (w.ready('notes')) {
            <div class="card">
              <n-empty
                icon="knowledge"
                title="No notes here"
                hint="Capture a thought or change the filters to find earlier notes."
              />
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    .note {
      overflow-wrap: anywhere;
      line-height: 1.8;
    }
    .excerpt {
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
  `,
})
export class Knowledge {
  readonly editor = inject(Editor);
  readonly w = inject(Workspace);
  readonly search = new FormControl('', { nonNullable: true });
  readonly folder = signal('');
  readonly id = signal('');
  readonly section = signal('All notes');
  private query = toSignal(this.search.valueChanges, { initialValue: '' });
  readonly currentFolder = computed(() =>
    this.w.list('folders').find((f) => f.id === this.folder()),
  );
  readonly selected = computed(() => this.w.list('notes').find((n) => n.id === this.id()));
  readonly visible = computed(() => {
    const filter = this.section(),
      folder = this.currentFolder(),
      q = this.query().trim().toLowerCase();
    return this.w
      .list('notes')
      .filter(
        (n) =>
          n.archived === (filter === 'Archive') &&
          (filter !== 'Favorites' || n.favorite) &&
          (!folder || folder.id === n.folderId) &&
          (!q ||
            [n.title, n.kind, this.text(n.body), ...n.tags].join(' ').toLowerCase().includes(q)),
      );
  });
  readonly related = computed(() => {
    const note = this.selected();
    if (!note) return [];
    return this.w
      .list('notes')
      .filter(
        (n) =>
          !n.archived &&
          note.id !== n.id &&
          ((n.projectId && n.projectId === note.projectId) ||
            (n.folderId && n.folderId === note.folderId) ||
            n.tags.some((t) => note.tags.includes(t))),
      )
      .slice(0, 5);
  });
  constructor() {
    this.w.load('notes', 'folders', 'projects');
  }
  text(body: string) {
    return body
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  star(n: Note) {
    const { id, createdAt, ...fields } = n;
    void this.w.run(id, () => this.w.save('notes', { ...fields, favorite: !n.favorite }, id));
  }
}
