package app.nova.work;

import app.nova.LiveRefresh;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

import static app.nova.work.WorkspaceRules.missing;
import static app.nova.work.WorkspaceStore.Kind.NOTIFICATIONS;

@Service
class Automations {
    private final JdbcTemplate db;
    private final WorkspaceStore store;
    private final ApplicationEventPublisher events;

    Automations(JdbcTemplate db, WorkspaceStore store, ApplicationEventPublisher events) {
        this.db = db;
        this.store = store;
        this.events = events;
    }

    @Transactional
    public JsonNode markRead(UUID owner, UUID id, boolean read) {
        store.lock(owner);
        if (db.update("update notifications set read=? where owner_id=? and id=?", read, owner, id) != 1) {
            throw missing();
        }
        events.publishEvent(new LiveRefresh(owner));
        return store.get(owner, NOTIFICATIONS, id);
    }

    private record Rule(UUID id, String title, String action) {}
    private record Project(String title, String priority) {}

    @Transactional
    public void fire(UUID owner, String trigger, String subject, String priority, UUID projectId) {
        var rules = db.query("""
                select id,title,action from automations
                where owner_id=? and enabled and trigger=? and (condition='always' or ?='high')
                order by created_at,id
                """, (rs, i) -> new Rule(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3)),
                owner, trigger, priority);
        String body = switch (trigger) {
            case "task_overdue" -> "Task overdue: ";
            case "task_done" -> "Task completed: ";
            case "project_completed" -> "Project completed: ";
            case "reminder_due" -> "Reminder: ";
            default -> throw new IllegalArgumentException("Unknown trigger");
        } + subject;
        boolean hasNotificationRule = false;
        for (Rule rule : rules) {
            boolean success;
            String detail;
            if ("notify".equals(rule.action())) {
                hasNotificationRule = true;
                success = send(owner, rule.title(), body);
                detail = success ? "Notification sent" : "Notifications disabled";
            } else {
                // Only a real transition can emit a second event. That event is terminal for this action.
                success = projectId != null && !trigger.equals("project_completed") && complete(owner, projectId);
                detail = success ? "Project completed" : "No eligible project";
            }
            db.update("""
                    insert into executions(owner_id,automation_id,title,status,detail) values (?,?,?,?,?)
                    """, owner, rule.id(), rule.title(), success ? "success" : "skipped", detail + ". " + body);
        }
        if (!hasNotificationRule && (trigger.equals("reminder_due") || trigger.equals("task_overdue"))) {
            send(owner, trigger.equals("task_overdue") ? "Task overdue" : "Reminder", subject);
        }
    }

    private boolean complete(UUID owner, UUID projectId) {
        var projects = db.query("""
                update projects set status='completed'
                where owner_id=? and id=? and status in ('active','planned')
                returning title,priority
                """, (rs, i) -> new Project(rs.getString(1), rs.getString(2)), owner, projectId);
        if (projects.isEmpty()) return false;
        Project project = projects.getFirst();
        store.activity(owner, "Completed project: " + project.title());
        fire(owner, "project_completed", project.title(), project.priority(), projectId);
        return true;
    }

    boolean send(UUID owner, String title, String body) {
        int count = db.update("""
                insert into notifications(owner_id,title,body)
                select owner_id,?,? from preferences where owner_id=? and notifications
                """, title, body, owner);
        if (count == 1) events.publishEvent(new LiveRefresh(owner));
        return count == 1;
    }
}
