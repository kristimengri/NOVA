package app.nova.work;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import jakarta.validation.constraints.*;

import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static java.util.Objects.requireNonNullElse;

final class Inputs {
    @Retention(RetentionPolicy.RUNTIME)
    @Constraint(validatedBy = {})
    @NotBlank @Size(max = 160) @Pattern(regexp = "[^\\p{Cntrl}]+")
    @interface Title {
        String message() default "Invalid title";
        Class<?>[] groups() default {};
        Class<? extends Payload>[] payload() default {};
    }

    private static final String PRIORITY = "low|medium|high";

    record Project(@Title String title, @Size(max = 20000) String description,
                   @Pattern(regexp = "planned|active|completed|archived") String status,
                   @Pattern(regexp = PRIORITY) String priority, LocalDate startDate, LocalDate dueDate,
                   @Size(max = 32) List<@NotBlank @Size(max = 40) String> tags) {
        Project {
            status = requireNonNullElse(status, "active");
            priority = requireNonNullElse(priority, "medium");
        }
    }

    record Task(@Title String title, @Size(max = 20000) String description,
                @Pattern(regexp = "todo|doing|done") String status,
                @Pattern(regexp = PRIORITY) String priority, LocalDate startDate, LocalDate dueDate,
                UUID projectId, UUID parentId, @Size(max = 100) List<@NotNull UUID> dependencyIds,
                @PositiveOrZero Integer estimateMinutes, @PositiveOrZero Integer actualMinutes,
                @Pattern(regexp = "none|daily|weekly|monthly") String recurrence, OffsetDateTime reminderAt,
                @Size(max = 32) List<@NotBlank @Size(max = 40) String> tags) {
        Task {
            status = requireNonNullElse(status, "todo");
            priority = requireNonNullElse(priority, "medium");
            recurrence = requireNonNullElse(recurrence, "none");
            dependencyIds = requireNonNullElse(dependencyIds, List.of());
            estimateMinutes = requireNonNullElse(estimateMinutes, 0);
            actualMinutes = requireNonNullElse(actualMinutes, 0);
        }
    }

    record Milestone(@Title String title, UUID projectId, UUID goalId, LocalDate dueDate, Boolean done) {
        Milestone { done = requireNonNullElse(done, false); }
    }
    record Comment(UUID taskId, UUID projectId, @NotBlank @Size(max = 10000) String body) {}
    record Event(@Title String title, @Size(max = 20000) String description, @NotNull OffsetDateTime startAt,
                 @NotNull OffsetDateTime endAt, OffsetDateTime reminderAt, UUID projectId) {}
    record Named(@Title String title) {}
    record Note(@Title String title, @Size(max = 200000) String body,
                @NotNull @Pattern(regexp = "note|document|idea|research|link|meeting") String kind,
                UUID folderId, UUID projectId, @Size(max = 32) List<@NotBlank @Size(max = 40) String> tags,
                Boolean favorite, Boolean archived) {
        Note {
            kind = requireNonNullElse(kind, "note");
            favorite = requireNonNullElse(favorite, false);
            archived = requireNonNullElse(archived, false);
        }
    }
    record Goal(@Title String title, @Size(max = 20000) String description,
                @NotNull @Pattern(regexp = "daily|weekly|monthly|long") String period,
                @Positive int target, @PositiveOrZero Integer progress, LocalDate dueDate, UUID projectId, UUID taskId) {
        Goal { progress = requireNonNullElse(progress, 0); }
    }
    record Entry(@NotNull Boolean done) {}
    record Focus(UUID taskId, @NotNull @Pattern(regexp = "work|break") String kind,
                 @NotNull OffsetDateTime startAt, @Min(1) @Max(1440) int minutes) {}
    record Read(@NotNull Boolean read) {}
    record Automation(@Title String title,
                      @NotNull @Pattern(regexp = "task_overdue|task_done|project_completed|reminder_due") String trigger,
                      @NotNull @Pattern(regexp = "always|high") String condition,
                      @NotNull @Pattern(regexp = "notify|complete_project") String action, Boolean enabled) {
        Automation { enabled = requireNonNullElse(enabled, true); }
    }
}
