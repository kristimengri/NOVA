package app.nova.work;

import app.nova.work.WorkspaceStore.Kind;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.time.LocalDate;
import java.util.UUID;

import static app.nova.work.Inputs.*;
import static app.nova.work.WorkspaceRules.*;
import static app.nova.work.WorkspaceStore.Kind.*;

@Service
@Transactional
class WorkspaceService {
    private final WorkspaceStore store;
    private final JdbcTemplate db;
    private final Automations rules;

    WorkspaceService(WorkspaceStore store, JdbcTemplate db, Automations rules) {
        this.store = store;
        this.db = db;
        this.rules = rules;
    }

    public void delete(UUID owner, Kind kind, UUID id) {
        store.lock(owner);
        store.delete(owner, kind, id);
    }

    public JsonNode project(UUID owner, UUID id, Project form) {
        dateRange(form.startDate(), form.dueDate());
        store.lock(owner);
        boolean completed = form.status().equals("completed") && (id == null || !db.queryForObject("""
                select exists(select from projects where owner_id=? and id=? and status='completed')
                """, Boolean.class, owner, id));
        UUID saved = store.save(owner, PROJECTS, id, form.title().strip(),
                "title,description,status,priority,start_date,due_date,tags",
                form.title().strip(), text(form.description()), form.status(), form.priority(), form.startDate(),
                form.dueDate(), tags(form.tags()));
        if (completed) rules.fire(owner, "project_completed", form.title().strip(), form.priority(), saved);
        return store.get(owner, PROJECTS, saved);
    }

    public JsonNode milestone(UUID owner, UUID id, Milestone form) {
        oneParent(form.projectId(), form.goalId());
        store.lock(owner);
        store.require(owner, PROJECTS, form.projectId());
        store.require(owner, GOALS, form.goalId());
        UUID saved = store.save(owner, MILESTONES, id, form.title().strip(), "title,project_id,goal_id,due_date,done",
                form.title().strip(), form.projectId(), form.goalId(), form.dueDate(), form.done());
        return store.get(owner, MILESTONES, saved);
    }

    public JsonNode comment(UUID owner, Comment form) {
        oneParent(form.taskId(), form.projectId());
        store.lock(owner);
        store.require(owner, TASKS, form.taskId());
        store.require(owner, PROJECTS, form.projectId());
        UUID saved = store.save(owner, COMMENTS, null, null, "task_id,project_id,body",
                form.taskId(), form.projectId(), text(form.body()).strip());
        return store.get(owner, COMMENTS, saved);
    }

    public JsonNode event(UUID owner, UUID id, Event form) {
        if (!form.endAt().isAfter(form.startAt())) throw invalid("An event must end after it starts");
        store.lock(owner);
        store.require(owner, PROJECTS, form.projectId());
        UUID saved = store.save(owner, EVENTS, id, form.title().strip(),
                "title,description,start_at,end_at,reminder_at,project_id",
                form.title().strip(), text(form.description()), form.startAt(), form.endAt(), form.reminderAt(),
                form.projectId());
        return store.get(owner, EVENTS, saved);
    }

    public JsonNode named(UUID owner, Kind kind, UUID id, Named form) {
        if (kind != FOLDERS && kind != HABITS) throw missing();
        store.lock(owner);
        UUID saved = store.save(owner, kind, id, form.title().strip(), "title", form.title().strip());
        return store.get(owner, kind, saved);
    }

    public JsonNode note(UUID owner, UUID id, Note form) {
        String body = richText(form.body());
        store.lock(owner);
        store.require(owner, FOLDERS, form.folderId());
        store.require(owner, PROJECTS, form.projectId());
        UUID saved = store.save(owner, NOTES, id, form.title().strip(),
                "title,body,kind,folder_id,project_id,tags,favorite,archived",
                form.title().strip(), body, form.kind(), form.folderId(), form.projectId(), tags(form.tags()),
                form.favorite(), form.archived());
        return store.get(owner, NOTES, saved);
    }

    public JsonNode goal(UUID owner, UUID id, Goal form) {
        store.lock(owner);
        store.require(owner, PROJECTS, form.projectId());
        store.require(owner, TASKS, form.taskId());
        UUID saved = store.save(owner, GOALS, id, form.title().strip(),
                "title,description,period,target,progress,due_date,project_id,task_id",
                form.title().strip(), text(form.description()), form.period(), form.target(), form.progress(),
                form.dueDate(), form.projectId(), form.taskId());
        db.update("""
                insert into goal_history(owner_id,goal_id,progress,target)
                select ?,?,?,? where not exists (
                    select 1 from (select progress,target from goal_history where owner_id=? and goal_id=?
                                   order by recorded_at desc,id limit 1) last_value
                    where progress=? and target=?)
                """, owner,saved,form.progress(),form.target(),owner,saved,form.progress(),form.target());
        return store.get(owner, GOALS, saved);
    }

    public void entry(UUID owner, UUID habit, LocalDate date, boolean done) {
        store.lock(owner);
        store.require(owner, HABITS, habit);
        int changed = done ? db.update("""
                insert into habit_entries(owner_id,habit_id,entry_date) values (?,?,?) on conflict do nothing
                """, owner, habit, date)
                : db.update("delete from habit_entries where owner_id=? and habit_id=? and entry_date=?",
                    owner, habit, date);
        if (changed == 1) store.activity(owner, (done ? "Completed" : "Reopened") + " habit for " + date);
    }

    public JsonNode focus(UUID owner, Focus form) {
        store.lock(owner);
        store.require(owner, TASKS, form.taskId());
        if (form.taskId() != null && form.kind().equals("work")) {
            int changed = db.update("""
                    update tasks set actual_minutes=actual_minutes+?
                    where owner_id=? and id=? and actual_minutes<=?
                    """, form.minutes(), owner, form.taskId(), Integer.MAX_VALUE - form.minutes());
            if (changed == 0) throw invalid("Task duration exceeds limit");
        }
        UUID saved = store.save(owner, FOCUS, null, form.minutes() + " min " + form.kind(),
                "task_id,kind,start_at,minutes", form.taskId(), form.kind(), form.startAt(), form.minutes());
        return store.get(owner, FOCUS, saved);
    }

    public JsonNode automation(UUID owner, UUID id, Automation form) {
        store.lock(owner);
        UUID saved = store.save(owner, AUTOMATIONS, id, form.title().strip(),
                "title,trigger,condition,action,enabled", form.title().strip(), form.trigger(), form.condition(),
                form.action(), form.enabled());
        return store.get(owner, AUTOMATIONS, saved);
    }
}
