package app.nova.work;

import jakarta.validation.Validator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.time.*;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;

import static app.nova.work.Inputs.Task;
import static app.nova.work.WorkspaceRules.*;
import static app.nova.work.WorkspaceStore.Kind.*;

@Service
@Transactional
public class TaskCreator {
    private final WorkspaceStore store;
    private final JdbcTemplate db;
    private final Validator validator;
    private final Automations automations;

    TaskCreator(WorkspaceStore store, JdbcTemplate db, Validator validator, Automations automations) {
        this.store = store;
        this.db = db;
        this.validator = validator;
        this.automations = automations;
    }

    public Object createSuggested(UUID ownerId, String title, String description, String priority,
                                  LocalDate dueDate, UUID projectId) {
        return save(ownerId, null, new Task(title, description, "todo", priority, null, dueDate,
                projectId, null, List.of(), 0, 0, "none", null, List.of()));
    }

    public JsonNode save(UUID owner, UUID id, Task task) {
        if (!validator.validate(task).isEmpty()) throw invalid("Invalid task");
        dateRange(task.startDate(), task.dueDate());
        ZoneId zone = store.lock(owner);
        store.require(owner, PROJECTS, task.projectId());
        Completion before = id == null ? new Completion(null) : db.query(
                "select completed_at from tasks where owner_id=? and id=?",
                (rs, i) -> new Completion(rs.getObject(1, OffsetDateTime.class)), owner, id)
                .stream().findFirst().orElseThrow(WorkspaceRules::missing);
        checkLinks(owner, id, task);
        OffsetDateTime completed = null;
        if (task.status().equals("done")) {
            completed = before.at() == null ? OffsetDateTime.now(ZoneOffset.UTC) : before.at();
        }
        UUID saved = persist(owner, id, task, completed);
        if (completed != null && before.at() == null) {
            db.update("""
                    insert into task_completions(owner_id,task_id,title,actual_minutes,completed_at)
                    values (?,?,?,?,?)
                    """, owner, saved, task.title().strip(), task.actualMinutes(), completed);
            if (!task.recurrence().equals("none") && db.update("""
                    update tasks set spawned=true where owner_id=? and id=? and not spawned
                    """, owner, saved) == 1) {
                persist(owner, null, next(task, completed.atZoneSameInstant(zone)), null);
            }
            automations.fire(owner, "task_done", task.title().strip(), task.priority(), task.projectId());
        }
        return store.get(owner, TASKS, saved);
    }

    private record Completion(OffsetDateTime at) {}

    private UUID persist(UUID owner, UUID id, Task task, OffsetDateTime completedAt) {
        UUID saved = store.save(owner, TASKS, id, task.title().strip(), """
                title,description,status,priority,start_date,due_date,project_id,parent_id,estimate_minutes,
                actual_minutes,recurrence,reminder_at,tags,completed_at
                """, task.title().strip(), text(task.description()), task.status(), task.priority(), task.startDate(),
                task.dueDate(), task.projectId(), task.parentId(), task.estimateMinutes(), task.actualMinutes(),
                task.recurrence(), task.reminderAt(), tags(task.tags()), completedAt);
        if (id != null) db.update("delete from task_dependencies where owner_id=? and task_id=?", owner, id);
        if (!task.dependencyIds().isEmpty()) {
            db.update("""
                    insert into task_dependencies(owner_id,task_id,dependency_id)
                    select ?,?,unnest(?::uuid[])
                    """, owner, saved, new SqlArrayValue("uuid", task.dependencyIds().toArray()));
        }
        return saved;
    }

    private void checkLinks(UUID owner, UUID id, Task task) {
        var links = new HashSet<>(task.dependencyIds());
        if (links.size() != task.dependencyIds().size()) throw invalid("Repeated dependency");
        if (task.parentId() != null) links.add(task.parentId());
        if (links.isEmpty()) return;
        if (links.contains(id)) throw invalid("A task cannot refer to itself");
        var linked = db.query("select id,status from tasks where owner_id=? and id=any(?)",
                (rs, i) -> new Link(rs.getObject(1, UUID.class), rs.getString(2)), owner,
                new SqlArrayValue("uuid", links.toArray()));
        if (linked.size() != links.size()) throw missing();
        if (task.status().equals("done") && linked.stream().anyMatch(link ->
                task.dependencyIds().contains(link.id()) && !link.status().equals("done"))) {
            throw invalid("Complete dependencies first");
        }
        if (id != null && db.queryForObject("""
                with recursive edges(source,destination) as (
                    select id,parent_id from tasks where owner_id=? and parent_id is not null
                    union all
                    select task_id,dependency_id from task_dependencies where owner_id=?
                ), reachable(node) as (
                    select unnest(?::uuid[])
                    union
                    select e.destination from edges e join reachable r on e.source=r.node
                )
                select exists(select from reachable where node=?)
                """, Boolean.class, owner, owner, new SqlArrayValue("uuid", links.toArray()), id)) {
            throw invalid("Circular task relationship");
        }
    }

    private record Link(UUID id, String status) {}

    static Task next(Task prior, ZonedDateTime completion) {
        Period interval = switch (prior.recurrence()) {
            case "daily" -> Period.ofDays(1);
            case "weekly" -> Period.ofWeeks(1);
            case "monthly" -> Period.ofMonths(1);
            default -> throw invalid("Invalid recurrence");
        };
        LocalDate start = prior.startDate();
        LocalDate due = prior.dueDate();
        if (due == null) {
            due = completion.toLocalDate();
            if (start != null && start.isAfter(due)) due = start;
        }
        OffsetDateTime reminder = prior.reminderAt() == null ? null
                : prior.reminderAt().atZoneSameInstant(completion.getZone()).plus(interval).toOffsetDateTime();
        return new Task(prior.title(), prior.description(), "todo", prior.priority(),
                start == null ? null : start.plus(interval), due.plus(interval), prior.projectId(), prior.parentId(),
                prior.dependencyIds(), prior.estimateMinutes(), 0, prior.recurrence(), reminder, prior.tags());
    }
}
