package app.nova.work;

import app.nova.LiveRefresh;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import app.nova.TestDatabase;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.TransactionStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static app.nova.work.Inputs.*;
import static app.nova.work.WorkspaceStore.Kind.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class WorkspacePostgresIT {
    private final UUID owner = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();
    private final List<Object> refreshes = new ArrayList<>();
    private final DriverManagerDataSource source = TestDatabase.source();
    private final JdbcTemplate db = new JdbcTemplate(source);
    private final JdbcTransactionManager manager = new JdbcTransactionManager(source);
    private final WorkspaceStore store = new WorkspaceStore(db, JsonMapper.builder().build());
    private final Automations rules = new Automations(db, store, refreshes::add);
    private final WorkspaceService work = new WorkspaceService(store, db, rules);
    private final Attachments files = new Attachments(store, db);
    private final ValidatorFactory validation = Validation.buildDefaultValidatorFactory();
    private final TaskCreator tasks = new TaskCreator(store, db, validation.getValidator(), rules);
    private TransactionStatus transaction;

    @BeforeEach
    void isolate() {
        transaction = manager.getTransaction(null);
        String schema = "work_test_" + owner.toString().replace("-", "");
        db.execute("create schema " + schema);
        db.execute("set local search_path to " + schema);
        new ResourceDatabasePopulator(new ClassPathResource("db/migration/V1__identity.sql"),
                new ClassPathResource("db/migration/V2__workspace.sql"),
                new ClassPathResource("db/migration/V4__progress_history.sql")).execute(source);
        for (UUID user : List.of(owner, other)) {
            db.update("insert into users(id,email,name,password_hash,zone) values (?,?,'Test','unused','UTC')",
                    user, user + "@example.invalid");
            db.update("insert into preferences(owner_id) values (?)", user);
        }
    }

    @AfterEach
    void rollback() {
        if (transaction != null) manager.rollback(transaction);
        validation.close();
    }

    private static UUID id(JsonNode value) {
        return UUID.fromString(value.get("id").asString());
    }

    private UUID project() {
        return id(work.project(owner, null, new Project("Example", null, "active", "high", null, null,
                List.of("team", " Team "))));
    }

    private static Task task(String status, UUID project, UUID parent, UUID... dependencies) {
        return new Task("Plan 10%", "", status, "high", null, LocalDate.of(2026, 1, 31), project, parent,
                List.of(dependencies), 15, 10, "monthly", null, List.of("Planning"));
    }

    @Test
    void mvcUsesPrincipalAndReturnsContractShapeForPartialCreateAndFullUpdate() throws Exception {
        var mvc = MockMvcBuilders.standaloneSetup(new WorkspaceController(store, work, tasks, rules, files)).build();
        var user = new TestingAuthenticationToken(owner.toString(), null);
        var response = mvc.perform(post("/api/tasks").principal(user).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Plan\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("todo"))
                .andExpect(jsonPath("$.dependencyIds").isArray())
                .andExpect(jsonPath("$.tags").isEmpty())
                .andExpect(jsonPath("$.createdAt").isString())
                .andExpect(jsonPath("$.ownerId").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        UUID id = id(JsonMapper.builder().build().readTree(response));
        mvc.perform(put("/api/tasks/{id}", id).principal(user).contentType(MediaType.APPLICATION_JSON)
                        .content(response.replace("\"todo\"", "\"doing\""))).andExpect(status().isOk());
        mvc.perform(get("/api/tasks").principal(user).param("q", "PLAn"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].status").value("doing"));
        mvc.perform(post("/api/projects").principal(user).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\" \"}")).andExpect(status().isBadRequest());
        mvc.perform(delete("/api/tasks/{id}", id).principal(user)).andExpect(status().isNoContent());
    }

    @Test
    void validatesSuggestedTasksAndGraphBeforeAnyWrite() {
        UUID project = project();
        var proposed = (JsonNode) tasks.createSuggested(owner, "Draft", null, "medium", null, project);
        assertEquals("", proposed.get("description").asString());
        assertEquals("todo", proposed.get("status").asString());
        assertFalse(proposed.has("ownerId"));
        assertTrue(proposed.get("dependencyIds").isEmpty());
        assertThrows(ResponseStatusException.class, () -> tasks.createSuggested(owner, "", null, "high", null, project));
        assertEquals(404, assertThrows(ResponseStatusException.class, () ->
                tasks.createSuggested(other, "X", null, "high", null, project)).getStatusCode().value());
        UUID a = id(proposed);
        UUID b = id(tasks.save(owner, null, task("todo", project, a)));
        UUID c = id(tasks.save(owner, null, task("todo", project, null, b)));
        assertThrows(ResponseStatusException.class, () -> tasks.save(owner, a, task("todo", project, null, c)));
        assertThrows(ResponseStatusException.class, () -> tasks.save(owner, c, task("done", project, null, b)));
        assertThrows(ResponseStatusException.class, () -> work.delete(other, TASKS, a));
        assertEquals(2, store.list(owner, TASKS, 0, 100, "%").size());
        assertTrue(store.list(other, TASKS, 0, 100, "").isEmpty());
    }

    @Test
    void stablePagesKeepEqualTimestampsDistinctAndForeignKeysEnforceOwner() {
        UUID project = project();
        db.update("insert into projects(owner_id,title) select ?, 'Item ' || i from generate_series(1,100) i", owner);
        var first = store.list(owner, PROJECTS, 0, 500, "");
        var last = store.list(owner, PROJECTS, 1, 500, "");
        assertEquals(100, first.size());
        assertEquals(1, last.size());
        assertFalse(first.contains(last.getFirst()));
        assertEquals(first, store.list(owner, PROJECTS, 0, 100, ""));
        assertThrows(DataIntegrityViolationException.class, () -> db.update(
                "insert into tasks(owner_id,title,project_id) values (?,'Foreign project',?)", other, project));
    }

    @Test
    void completionPersistsHistoryAndFiresOnceWithoutProjectLoops() {
        UUID project = project();
        work.automation(owner, null, new Automation("Finish", "task_done", "high", "complete_project", true));
        work.automation(owner, null, new Automation("Loop", "project_completed", "always", "complete_project", true));
        work.automation(owner, null, new Automation("Notice", "project_completed", "high", "notify", true));
        UUID task = id(tasks.save(owner, null, task("doing", project, null)));
        var completed = tasks.save(owner, task, task("done", project, null));
        assertEquals(completed.get("completedAt"), tasks.save(owner, task, task("done", project, null)).get("completedAt"));
        assertEquals(1, db.queryForObject("select count(*) from task_completions where owner_id=?", Integer.class, owner));
        var next = store.list(owner, TASKS, 0, 100, "todo").getFirst();
        assertEquals("2026-02-28", next.get("dueDate").asString());
        assertEquals("completed", store.get(owner, PROJECTS, project).get("status").asString());
        assertEquals(3, store.list(owner, EXECUTIONS, 0, 100, "").size());
        assertEquals(1, store.list(owner, EXECUTIONS, 0, 100, "skipped").size());
        assertEquals(List.of(new LiveRefresh(owner)), refreshes);
        UUID notice = id(store.list(owner, NOTIFICATIONS, 0, 100, "").getFirst());
        assertThrows(ResponseStatusException.class, () -> rules.markRead(other, notice, true));
        assertTrue(rules.markRead(owner, notice, true).get("read").asBoolean());
        tasks.save(owner, task, task("doing", project, null));
        tasks.save(owner, task, task("done", project, null));
        assertEquals(2, store.list(owner, TASKS, 0, 100, "").size());
    }

    @Test
    void reportsPreserveCompletedWorkAndOnlyRecordGoalProgressChanges() {
        UUID project = project();
        UUID task = id(tasks.save(owner, null, task("done", project, null)));
        tasks.save(owner, task, task("doing", project, null));
        assertEquals(1, store.list(owner, COMPLETIONS, 0, 10, "").size());
        assertTrue(store.list(other, COMPLETIONS, 0, 10, "").isEmpty());
        UUID goal = id(work.goal(owner, null, new Goal("Read", "", "monthly", 5, 0, null, project, null)));
        var updated = new Goal("Read books", "", "monthly", 5, 2, null, project, null);
        work.goal(owner, goal, updated);
        var history = work.goal(owner, goal, updated).get("history");
        assertEquals(2,history.size());
        assertEquals(2,history.get(0).get("progress").asInt());
        assertEquals(0,history.get(1).get("progress").asInt());
    }

    @Test
    void schedulerClaimsRemindersOnceAndRespectsTimezoneAndOptOut() {
        db.update("update users set zone='Pacific/Kiritimati' where id=?", owner);
        db.update("update users set zone='Pacific/Honolulu' where id=?", other);
        var date = db.queryForObject("select (now() at time zone 'Pacific/Honolulu')::date", LocalDate.class);
        var past = OffsetDateTime.parse("2000-01-01T00:00:00Z");
        for (UUID user : List.of(owner, other)) {
            tasks.save(user, null, new Task("Check", null, null, null, null, date, null, null,
                    null, 0, 0, null, past, null));
        }
        work.event(owner, null, new Event("Sync", null, past, past.plusHours(1), past, null));
        work.project(owner, null, new Project("Report", "", "active", "high", null, date, List.of()));
        var scheduler = new ReminderScheduler(db, rules, manager);
        scheduler.run();
        scheduler.run();
        assertEquals(4, store.list(owner, NOTIFICATIONS, 0, 100, "").size());
        assertEquals(1, store.list(other, NOTIFICATIONS, 0, 100, "").size());
        db.update("update preferences set notifications=false where owner_id=?", other);
        work.event(other, null, new Event("Offline", null, past, past.plusHours(1), past, null));
        scheduler.run();
        assertEquals(5, refreshes.size());
    }

    @Test
    void linkedResourcesStayPrivateAndDeletionPreservesIndependentRecords() {
        UUID project = project();
        UUID task = id(tasks.save(owner, null, task("todo", project, null)));
        var focus = new Focus(task, "work", OffsetDateTime.now().minusHours(1), 10);
        work.focus(owner, focus);
        work.focus(owner, new Focus(task, "break", focus.startAt().plusMinutes(10), 5));
        assertEquals(20, store.get(owner, TASKS, task).get("actualMinutes").asInt());
        UUID goal = id(work.goal(owner, null, new Goal("Goal", null, "weekly", 5, 2, null, project, task)));
        work.milestone(owner, null, new Milestone("Start", null, goal, null, false));
        work.comment(owner, new Comment(null, project, "Feedback"));
        UUID folder = id(work.named(owner, FOLDERS, null, new Named("Folder")));
        UUID note = id(work.note(owner, null, new Note("Note", "<b>Bold</b>", "note", folder, project, null, true, false)));
        var file = new MockMultipartFile("file", "sample.txt", "text/plain", new byte[]{65});
        var metadata = files.add(owner, null, project, file);
        assertFalse(metadata.has("content"));
        assertArrayEquals(new byte[]{65}, files.download(owner, id(metadata)).content());
        assertThrows(ResponseStatusException.class, () -> files.download(other, id(metadata)));
        UUID habit = id(work.named(owner, HABITS, null, new Named("Walk")));
        work.named(owner, HABITS, habit, new Named("Run"));
        LocalDate date = LocalDate.of(2026, 1, 1);
        work.entry(owner, habit, date, true);
        work.entry(owner, habit, date, true);
        assertEquals(1, store.get(owner, HABITS, habit).get("dates").size());
        work.entry(owner, habit, date, false);
        assertTrue(store.get(owner, HABITS, habit).get("dates").isEmpty());
        for (var kind : WorkspaceStore.Kind.values()) {
            assertTrue(store.list(other, kind, 0, 100, "test").isEmpty());
        }
        work.delete(owner, PROJECTS, project);
        assertTrue(store.list(owner, ATTACHMENTS, 0, 100, "").isEmpty());
        assertTrue(store.list(owner, COMMENTS, 0, 100, "").isEmpty());
        assertTrue(store.get(owner, NOTES, note).get("projectId").isNull());
        assertTrue(store.get(owner, TASKS, task).get("projectId").isNull());
    }
}
