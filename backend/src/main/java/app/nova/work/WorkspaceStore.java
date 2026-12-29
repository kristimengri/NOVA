package app.nova.work;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.ZoneId;
import java.util.*;

import static app.nova.work.WorkspaceRules.*;

@Repository
class WorkspaceStore {
    // Projections are explicit: never serialize owner IDs, file contents or internal scheduler state.
    enum Kind {
        PROJECTS("project", """
            title, description, status, priority, start_date as "startDate", due_date as "dueDate", tags
            """, "title,description,tags,status,priority"),
        TASKS("task", """
            title, description, status, priority, start_date as "startDate", due_date as "dueDate",
            project_id as "projectId", parent_id as "parentId",
            array(select d.dependency_id from task_dependencies d
                  where d.owner_id=c.owner_id and d.task_id=c.id order by d.dependency_id) as "dependencyIds",
            estimate_minutes as "estimateMinutes", actual_minutes as "actualMinutes", recurrence,
            reminder_at as "reminderAt", tags, completed_at as "completedAt"
            """, "title,description,tags,status,priority"),
        MILESTONES("milestone", """
            title, project_id as "projectId", goal_id as "goalId", due_date as "dueDate", done
            """, "title"),
        COMMENTS("comment", "task_id as \"taskId\", project_id as \"projectId\", body", "body"),
        EVENTS("event", """
            title, description, start_at as "startAt", end_at as "endAt", reminder_at as "reminderAt",
            project_id as "projectId"
            """, "title,description"),
        FOLDERS("folder", "title", "title"),
        NOTES("note", """
            title, body, kind, folder_id as "folderId", project_id as "projectId", tags, favorite, archived
            """, "title,body,tags,kind"),
        GOALS("goal", """
            title, description, period, target, progress, due_date as "dueDate",
            project_id as "projectId", task_id as "taskId",
            array(select json_build_object('id',h.id,'progress',h.progress,'target',h.target,'at',h.recorded_at)
                  from goal_history h where h.owner_id=c.owner_id and h.goal_id=c.id
                  order by h.recorded_at desc,h.id limit 30) as history
            """, "title,description"),
        COMPLETIONS("completion", "task_id as \"taskId\", title, actual_minutes as \"actualMinutes\"", "title"),
        HABITS("habit", """
            title, array(select h.entry_date from habit_entries h
                        where h.owner_id=c.owner_id and h.habit_id=c.id order by h.entry_date) as dates
            """, "title"),
        FOCUS("focus session", "task_id as \"taskId\", kind, start_at as \"startAt\", minutes", "kind"),
        NOTIFICATIONS("notification", "title, body, read", "title,body"),
        ACTIVITY("activity", "title", "title"),
        AUTOMATIONS("automation", "title, trigger, condition, action, enabled", "title,trigger,action"),
        EXECUTIONS("execution", "title, status, detail", "title,detail,status"),
        ATTACHMENTS("attachment", "task_id as \"taskId\", project_id as \"projectId\", name, size", "name");

        final String table;
        final String label;
        final String select;
        final String search;

        Kind(String label, String projection, String searchColumns) {
            this.label = label;
            this.table = name().toLowerCase(Locale.ROOT);
            this.select = """
                    select row_to_json(item)::text from (
                        select c.id, c.created_at as "createdAt", %s from %s c where c.owner_id=?
                    """.formatted(projection, table);
            this.search = " and strpos(lower(concat_ws(' '," + searchColumns + ")), lower(?)) > 0";
        }

        static Kind fromPath(String path) {
            for (Kind kind : values()) if (kind.table.equals(path)) return kind;
            throw missing();
        }
    }

    private final JdbcTemplate db;
    private final RowMapper<JsonNode> json;

    WorkspaceStore(JdbcTemplate db, ObjectMapper mapper) {
        this.db = db;
        this.json = (rs, row) -> mapper.readTree(rs.getString(1));
    }

    List<JsonNode> list(UUID owner, Kind kind, int page, int size, String query) {
        if (page < 0 || size < 1 || query.length() > 200) throw invalid("Invalid page, size or search term");
        int limit = Math.min(size, 100);
        long offset = (long) page * limit;
        String order = " order by c.created_at desc, c.id limit ? offset ?) item";
        if (query.isBlank()) return db.query(kind.select + order, json, owner, limit, offset);
        return db.query(kind.select + kind.search + order, json, owner, text(query).strip(), limit, offset);
    }

    JsonNode get(UUID owner, Kind kind, UUID id) {
        return db.query(kind.select + " and c.id=?) item", json, owner, id)
                .stream().findFirst().orElseThrow(WorkspaceRules::missing);
    }

    // Serialize graph changes, state transitions and reminder claims within one private workspace.
    ZoneId lock(UUID owner) {
        return db.query("select zone from users where id=? for no key update",
                (rs, i) -> ZoneId.of(rs.getString(1)), owner).stream().findFirst().orElseThrow(WorkspaceRules::missing);
    }

    void require(UUID owner, Kind kind, UUID id) {
        if (id != null && !db.queryForObject("select exists(select from " + kind.table + " where owner_id=? and id=?)",
                Boolean.class, owner, id)) throw missing();
    }

    // Only the service's fixed column lists are SQL. Each payload value is a bound parameter.
    UUID save(UUID owner, Kind kind, UUID id, String label, String columns, Object... values) {
        boolean creating = id == null;
        if (creating) id = UUID.randomUUID();
        String marks = String.join(",", Collections.nCopies(values.length, "?"));
        String sql = creating
                ? "insert into " + kind.table + " (" + columns + ",owner_id,id) values (" + marks + ",?,?)"
                : "update " + kind.table + " set (" + columns + ")=row(" + marks + ") where owner_id=? and id=?";
        Object[] args = Arrays.copyOf(values, values.length + 2);
        args[values.length] = owner;
        args[values.length + 1] = id;
        if (db.update(sql, args) != 1) throw missing();
        activity(owner, (creating ? "Created " : "Updated ") + kind.label + (label == null ? "" : ": " + label));
        return id;
    }

    void delete(UUID owner, Kind kind, UUID id) {
        String display = switch (kind) {
            case COMMENTS -> "''";
            case ATTACHMENTS -> "name";
            case PROJECTS, TASKS, MILESTONES, EVENTS, FOLDERS, NOTES, GOALS, HABITS, AUTOMATIONS -> "title";
            default -> throw missing();
        };
        String label = db.query("delete from " + kind.table + " where owner_id=? and id=? returning " + display,
                (rs, i) -> rs.getString(1), owner, id).stream().findFirst().orElseThrow(WorkspaceRules::missing);
        activity(owner, "Deleted " + kind.label + (label.isEmpty() ? "" : ": " + label));
    }

    void activity(UUID owner, String title) {
        db.update("insert into activity(owner_id,title) values (?,?)", owner, title);
    }
}
