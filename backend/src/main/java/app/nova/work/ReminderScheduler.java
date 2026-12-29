package app.nova.work;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

@Component
class ReminderScheduler {
    private static final Logger log = LoggerFactory.getLogger(ReminderScheduler.class);
    private final JdbcTemplate db;
    private final Automations automations;
    private final TransactionTemplate transaction;

    ReminderScheduler(JdbcTemplate db, Automations automations, PlatformTransactionManager manager) {
        this.db = db;
        this.automations = automations;
        this.transaction = new TransactionTemplate(manager);
    }

    @Scheduled(fixedDelayString = "${nova.reminders.delay-ms:60000}")
    public void run() {
        var dueOwners = db.queryForList("""
                select u.id from users u
                where exists (select from tasks t where t.owner_id=u.id and t.status<>'done' and
                    ((t.reminder_at<=now() and t.reminder_at is distinct from t.reminded_for)
                    or (t.due_date<(now() at time zone u.zone)::date and t.due_date is distinct from t.overdue_for)))
                or exists (select from events e where e.owner_id=u.id and e.reminder_at<=now()
                    and e.reminder_at is distinct from e.reminded_for)
                or exists (select from projects p where p.owner_id=u.id and p.status in ('active','planned')
                    and p.due_date<=(now() at time zone u.zone)::date and p.due_date is distinct from p.notified_due_date)
                order by u.id limit 100
                """, UUID.class);
        for (UUID owner : dueOwners) {
            try {
                transaction.executeWithoutResult(status -> process(owner));
            } catch (RuntimeException failure) {
                log.warn("Reminder transaction rolled back; will retry ({})", failure.getClass().getSimpleName());
            }
        }
    }

    private record Due(String title, String priority, UUID projectId) {}

    private void process(UUID owner) {
        // Multiple replicas may discover the same owner. Claims and their effects commit together.
        var zones = db.queryForList("select zone from users where id=? for no key update skip locked",
                String.class, owner);
        if (zones.isEmpty()) return;
        var projects = db.queryForList("""
                update projects set notified_due_date=due_date where owner_id=? and id in (
                    select id from projects where owner_id=? and status in ('active','planned')
                    and due_date<=(now() at time zone ?)::date and due_date is distinct from notified_due_date
                    order by due_date,id limit 50
                ) returning concat(title,' · ',due_date)
                """, String.class, owner, owner, zones.getFirst());
        for (String project : projects) automations.send(owner,"Project deadline",project);
        var tasks = db.query("""
                update tasks set reminded_for=reminder_at where owner_id=? and id in (
                    select id from tasks where owner_id=? and status<>'done' and reminder_at<=now()
                        and reminder_at is distinct from reminded_for order by reminder_at,id limit 50
                ) returning title,priority,project_id
                """, (rs, i) -> new Due(rs.getString(1), rs.getString(2), rs.getObject(3, UUID.class)), owner, owner);
        var events = db.query("""
                update events e set reminded_for=reminder_at where e.owner_id=? and e.id in (
                    select id from events where owner_id=? and reminder_at<=now()
                        and reminder_at is distinct from reminded_for order by reminder_at,id limit 50
                ) returning e.title,
                    (select p.priority from projects p where p.owner_id=e.owner_id and p.id=e.project_id),
                    e.project_id
                """, (rs, i) -> new Due(rs.getString(1), rs.getString(2), rs.getObject(3, UUID.class)), owner, owner);
        var overdue = db.query("""
                update tasks set overdue_for=due_date where owner_id=? and id in (
                    select id from tasks where owner_id=? and status<>'done' and due_date<(now() at time zone ?)::date
                        and due_date is distinct from overdue_for order by due_date,id limit 50
                ) returning title,priority,project_id
                """, (rs, i) -> new Due(rs.getString(1), rs.getString(2), rs.getObject(3, UUID.class)),
                owner, owner, zones.getFirst());
        for (Due task : tasks) automations.fire(owner, "reminder_due", task.title(), task.priority(), task.projectId());
        for (Due event : events) automations.fire(owner, "reminder_due", event.title(), event.priority(), event.projectId());
        for (Due task : overdue) automations.fire(owner, "task_overdue", task.title(), task.priority(), task.projectId());
    }
}
