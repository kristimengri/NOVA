package app.nova.work;

import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;

import static app.nova.work.Inputs.Task;
import static app.nova.work.WorkspaceRules.*;
import static org.junit.jupiter.api.Assertions.*;

class WorkspaceRulesTest {
    @Test
    void preservesLocalReminderTimeAcrossDaylightSavingAndResetsWork() {
        var task = new Task("Review", null, "done", "high", LocalDate.parse("2026-03-27"),
                LocalDate.parse("2026-03-28"), UUID.randomUUID(), UUID.randomUUID(), List.of(UUID.randomUUID()),
                45, 50, "daily", OffsetDateTime.parse("2026-03-28T09:30:00+01:00"), List.of("planning"));
        var next = TaskCreator.next(task, ZonedDateTime.parse("2026-03-28T10:00:00+01:00[Europe/Oslo]"));
        assertEquals(OffsetDateTime.parse("2026-03-29T09:30:00+02:00"), next.reminderAt());
        assertEquals(task.dueDate(), next.startDate());
        assertEquals(task.dependencyIds(), next.dependencyIds());
        assertEquals(task.projectId(), next.projectId());
        assertEquals("todo", next.status());
        assertEquals(0, next.actualMinutes());
        assertEquals(45, next.estimateMinutes());
    }

    @Test
    void monthlyUndatedOccurrenceUsesLocalCompletionDateAndClampsAtMonthEnd() {
        var task = new Task("Review", null, "done", "high", null, null, null, null,
                null, 0, 0, "monthly", null, null);
        var next = TaskCreator.next(task, ZonedDateTime.parse("2028-01-31T23:00:00-05:00[America/New_York]"));
        assertEquals(LocalDate.parse("2028-02-29"), next.dueDate());
    }

    @Test
    void stripsActiveContentAndExternalImagesButKeepsFormattingAndWebLinks() {
        String html = richText("""
                <h2 onclick="x()">Agenda</h2><script>run()</script><img src="https://example.org/">
                <a href="javascript:alert(1)">bad</a><a href="https://example.org">ok</a><b>bold</b>
                """);
        assertTrue(html.contains("<h2>Agenda</h2>"));
        assertTrue(html.contains("<b>bold</b>"));
        assertTrue(html.contains("href=\"https://example.org\""));
        for (String fragment : List.of("script", "onclick", "<img", "run()", "javascript:")) {
            assertFalse(html.contains(fragment), fragment);
        }
    }

    @Test
    void checksAttachmentBytesAndNameIndependentlyOfReportedMime() {
        var file = new MockMultipartFile("file", "résumé.txt", "application/octet-stream", new byte[]{65});
        assertEquals("résumé.txt", Attachments.checked(file).name());
        for (String name : List.of("../notes.txt", "a\\notes.txt", "notes.pdf", "notes.html", "a\r\nb.txt")) {
            assertThrows(ResponseStatusException.class, () -> Attachments.checked(
                    new MockMultipartFile("file", name, "text/plain", new byte[]{65})));
        }
        assertThrows(ResponseStatusException.class, () -> Attachments.checked(
                new MockMultipartFile("file", "notes.txt", "text/plain", new byte[]{0})));
    }

    @Test
    void rejectsInconsistentDatesParentsAndInvalidTitles() {
        UUID id = UUID.randomUUID();
        assertThrows(ResponseStatusException.class, () -> oneParent(null, null));
        assertThrows(ResponseStatusException.class, () -> oneParent(id, id));
        assertThrows(ResponseStatusException.class, () -> dateRange(LocalDate.of(2026, 5, 2), LocalDate.of(2026, 5, 1)));
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            for (String title : List.of(" ", "x".repeat(161), "a\0b")) {
                assertFalse(factory.getValidator().validate(new Inputs.Named(title)).isEmpty());
            }
        }
    }
}
