create view completions with (security_invoker = true) as
    select owner_id,id,task_id,title,actual_minutes,completed_at as created_at from task_completions;
create index completion_feed on task_completions(owner_id,completed_at desc,id);

create table goal_history (
    owner_id uuid not null,
    goal_id uuid not null,
    id uuid not null default gen_random_uuid(),
    progress integer not null check(progress>=0),
    target integer not null check(target>0),
    recorded_at timestamptz not null default clock_timestamp(),
    primary key(owner_id,id),
    foreign key(owner_id,goal_id) references goals on delete cascade
);
create index goal_timeline on goal_history(owner_id,goal_id,recorded_at desc,id);
insert into goal_history(owner_id,goal_id,progress,target)
    select owner_id,id,progress,target from goals;

alter table projects add column notified_due_date date;
create index project_deadlines on projects(owner_id,due_date) where status in ('active','planned');
