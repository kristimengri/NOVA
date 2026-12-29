create table projects (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    description text not null default '',
    status text not null default 'active' check (status in ('planned','active','completed','archived')),
    priority text not null default 'medium' check (priority in ('low','medium','high')),
    start_date date,
    due_date date,
    tags text[] not null default '{}' check (cardinality(tags) <= 32),
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    check (start_date <= due_date)
);
create index projects_feed on projects(owner_id, created_at desc, id);

create table tasks (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    description text not null default '',
    status text not null default 'todo' check (status in ('todo','doing','done')),
    priority text not null default 'medium' check (priority in ('low','medium','high')),
    start_date date,
    due_date date,
    project_id uuid,
    parent_id uuid,
    estimate_minutes integer not null default 0 check (estimate_minutes >= 0),
    actual_minutes integer not null default 0 check (actual_minutes >= 0),
    recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly')),
    reminder_at timestamptz,
    tags text[] not null default '{}' check (cardinality(tags) <= 32),
    completed_at timestamptz,
    spawned boolean not null default false,
    reminded_for timestamptz,
    overdue_for date,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete set null (project_id),
    foreign key (owner_id, parent_id) references tasks on delete set null (parent_id),
    check (id <> parent_id),
    check (start_date <= due_date),
    check ((status = 'done') = (completed_at is not null))
);
create index tasks_feed on tasks(owner_id, created_at desc, id);
create index tasks_project on tasks(owner_id, project_id);
create index tasks_parent on tasks(owner_id, parent_id);
create index tasks_reminders on tasks(owner_id, reminder_at)
    where status <> 'done' and reminder_at is distinct from reminded_for;
create index tasks_overdue on tasks(owner_id, due_date)
    where status <> 'done' and due_date is distinct from overdue_for;

create table task_dependencies (
    owner_id uuid not null,
    task_id uuid not null,
    dependency_id uuid not null,
    primary key (owner_id, task_id, dependency_id),
    foreign key (owner_id, task_id) references tasks on delete cascade,
    foreign key (owner_id, dependency_id) references tasks on delete cascade,
    check (task_id <> dependency_id)
);
create index dependent_tasks on task_dependencies(owner_id, dependency_id);

create table task_completions (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    task_id uuid,
    title varchar(160) not null,
    actual_minutes integer not null,
    completed_at timestamptz not null,
    primary key (owner_id, id),
    foreign key (owner_id, task_id) references tasks on delete set null (task_id)
);
create index task_history on task_completions(owner_id, task_id, completed_at desc);

create table goals (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    description text not null default '',
    period text not null check (period in ('daily','weekly','monthly','long')),
    target integer not null check (target > 0),
    progress integer not null default 0 check (progress >= 0),
    due_date date,
    project_id uuid,
    task_id uuid,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete set null (project_id),
    foreign key (owner_id, task_id) references tasks on delete set null (task_id)
);
create index goals_feed on goals(owner_id, created_at desc, id);
create index goals_project on goals(owner_id, project_id);
create index goals_task on goals(owner_id, task_id);

create table milestones (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    project_id uuid,
    goal_id uuid,
    due_date date,
    done boolean not null default false,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete cascade,
    foreign key (owner_id, goal_id) references goals on delete cascade,
    check (num_nonnulls(project_id, goal_id) = 1)
);
create index milestones_feed on milestones(owner_id, created_at desc, id);
create index milestones_project on milestones(owner_id, project_id);
create index milestones_goal on milestones(owner_id, goal_id);

create table comments (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    task_id uuid,
    project_id uuid,
    body text not null check (btrim(body) <> ''),
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete cascade,
    foreign key (owner_id, task_id) references tasks on delete cascade,
    check (num_nonnulls(project_id, task_id) = 1)
);
create index comments_feed on comments(owner_id, created_at desc, id);
create index comments_project on comments(owner_id, project_id);
create index comments_task on comments(owner_id, task_id);

create table attachments (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    task_id uuid,
    project_id uuid,
    name varchar(180) not null,
    content bytea not null check (octet_length(content) between 1 and 5242880),
    size integer generated always as (octet_length(content)) stored,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete cascade,
    foreign key (owner_id, task_id) references tasks on delete cascade,
    check (num_nonnulls(project_id, task_id) = 1)
);
create index attachments_feed on attachments(owner_id, created_at desc, id);
create index attachments_project on attachments(owner_id, project_id);
create index attachments_task on attachments(owner_id, task_id);

create table events (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    description text not null default '',
    start_at timestamptz not null,
    end_at timestamptz not null,
    reminder_at timestamptz,
    reminded_for timestamptz,
    project_id uuid,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete set null (project_id),
    check (end_at > start_at)
);
create index events_feed on events(owner_id, created_at desc, id);
create index events_project on events(owner_id, project_id);
create index events_reminders on events(owner_id, reminder_at)
    where reminder_at is distinct from reminded_for;

create table folders (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    created_at timestamptz not null default now(),
    primary key (owner_id, id)
);
create index folders_feed on folders(owner_id, created_at desc, id);

create table notes (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    body text not null default '',
    kind text not null check (kind in ('note','document','idea','research','link','meeting')),
    folder_id uuid,
    project_id uuid,
    tags text[] not null default '{}' check (cardinality(tags) <= 32),
    favorite boolean not null default false,
    archived boolean not null default false,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, project_id) references projects on delete set null (project_id),
    foreign key (owner_id, folder_id) references folders on delete set null (folder_id)
);
create index notes_feed on notes(owner_id, created_at desc, id);
create index notes_project on notes(owner_id, project_id);
create index notes_folder on notes(owner_id, folder_id);

create table habits (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    created_at timestamptz not null default now(),
    primary key (owner_id, id)
);
create index habits_feed on habits(owner_id, created_at desc, id);
create table habit_entries (
    owner_id uuid not null,
    habit_id uuid not null,
    entry_date date not null,
    primary key (owner_id, habit_id, entry_date),
    foreign key (owner_id, habit_id) references habits on delete cascade
);

create table focus (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    task_id uuid,
    kind text not null check (kind in ('work','break')),
    start_at timestamptz not null,
    minutes integer not null check (minutes between 1 and 1440),
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, task_id) references tasks on delete set null (task_id)
);
create index focus_feed on focus(owner_id, created_at desc, id);
create index focus_task on focus(owner_id, task_id);

create table activity (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title text not null,
    created_at timestamptz not null default now(),
    primary key (owner_id, id)
);
create index activity_feed on activity(owner_id, created_at desc, id);

create table notifications (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title text not null,
    body text not null,
    read boolean not null default false,
    created_at timestamptz not null default now(),
    primary key (owner_id, id)
);
create index notifications_feed on notifications(owner_id, created_at desc, id);

create table automations (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    title varchar(160) not null check (btrim(title) <> ''),
    trigger text not null check (trigger in ('task_overdue','task_done','project_completed','reminder_due')),
    condition text not null check (condition in ('always','high')),
    action text not null check (action in ('notify','complete_project')),
    enabled boolean not null default true,
    created_at timestamptz not null default now(),
    primary key (owner_id, id)
);
create index automations_feed on automations(owner_id, created_at desc, id);
create index automations_enabled on automations(owner_id, trigger) where enabled;

create table executions (
    owner_id uuid not null references users on delete cascade,
    id uuid not null default gen_random_uuid(),
    automation_id uuid,
    title text not null,
    status text not null check (status in ('success','skipped')),
    detail text not null,
    created_at timestamptz not null default now(),
    primary key (owner_id, id),
    foreign key (owner_id, automation_id) references automations on delete set null (automation_id)
);
create index executions_feed on executions(owner_id, created_at desc, id);
create index executions_automation on executions(owner_id, automation_id);
