package app.nova.work;

import app.nova.work.WorkspaceStore.Kind;
import jakarta.validation.Valid;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static app.nova.work.Inputs.*;
import static org.springframework.http.HttpStatus.CREATED;
import static org.springframework.http.HttpStatus.NO_CONTENT;

@RestController
@RequestMapping("/api")
class WorkspaceController {
    private static final String DELETABLE =
            "projects|tasks|milestones|comments|events|folders|notes|goals|habits|automations|attachments";
    private final WorkspaceStore store;
    private final WorkspaceService service;
    private final TaskCreator tasks;
    private final Automations automations;
    private final Attachments attachments;

    WorkspaceController(WorkspaceStore store, WorkspaceService service, TaskCreator tasks,
                        Automations automations, Attachments attachments) {
        this.store = store;
        this.service = service;
        this.tasks = tasks;
        this.automations = automations;
        this.attachments = attachments;
    }

    private static UUID owner(Authentication auth) {
        return UUID.fromString(auth.getName());
    }

    @GetMapping("/{collection:" + DELETABLE + "|focus|notifications|activity|executions|completions}")
    List<JsonNode> list(Authentication auth, @PathVariable String collection,
                        @RequestParam(defaultValue = "0") int page,
                        @RequestParam(defaultValue = "100") int size,
                        @RequestParam(defaultValue = "") String q) {
        return store.list(owner(auth), Kind.fromPath(collection), page, size, q);
    }

    @DeleteMapping("/{collection:" + DELETABLE + "}/{id}")
    @ResponseStatus(NO_CONTENT)
    void delete(Authentication auth, @PathVariable String collection, @PathVariable UUID id) {
        service.delete(owner(auth), Kind.fromPath(collection), id);
    }

    @PostMapping("/projects")
    @ResponseStatus(CREATED)
    JsonNode project(Authentication auth, @Valid @RequestBody Project form) {
        return service.project(owner(auth), null, form);
    }

    @PutMapping("/projects/{id}")
    JsonNode updateProject(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Project form) {
        return service.project(owner(auth), id, form);
    }

    @PostMapping("/tasks")
    @ResponseStatus(CREATED)
    JsonNode task(Authentication auth, @Valid @RequestBody Task form) {
        return tasks.save(owner(auth), null, form);
    }

    @PutMapping("/tasks/{id}")
    JsonNode updateTask(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Task form) {
        return tasks.save(owner(auth), id, form);
    }

    @PostMapping("/milestones")
    @ResponseStatus(CREATED)
    JsonNode milestone(Authentication auth, @Valid @RequestBody Milestone form) {
        return service.milestone(owner(auth), null, form);
    }

    @PutMapping("/milestones/{id}")
    JsonNode updateMilestone(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Milestone form) {
        return service.milestone(owner(auth), id, form);
    }

    @PostMapping("/comments")
    @ResponseStatus(CREATED)
    JsonNode comment(Authentication auth, @Valid @RequestBody Comment form) {
        return service.comment(owner(auth), form);
    }

    @PostMapping("/events")
    @ResponseStatus(CREATED)
    JsonNode event(Authentication auth, @Valid @RequestBody Event form) {
        return service.event(owner(auth), null, form);
    }

    @PutMapping("/events/{id}")
    JsonNode updateEvent(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Event form) {
        return service.event(owner(auth), id, form);
    }

    @PostMapping("/{collection:folders|habits}")
    @ResponseStatus(CREATED)
    JsonNode named(Authentication auth, @PathVariable String collection, @Valid @RequestBody Named form) {
        return service.named(owner(auth), Kind.fromPath(collection), null, form);
    }

    @PutMapping("/{collection:folders|habits}/{id}")
    JsonNode updateNamed(Authentication auth, @PathVariable String collection, @PathVariable UUID id,
                         @Valid @RequestBody Named form) {
        return service.named(owner(auth), Kind.fromPath(collection), id, form);
    }

    @PutMapping("/habits/{id}/entries/{date}")
    @ResponseStatus(NO_CONTENT)
    void entry(Authentication auth, @PathVariable UUID id, @PathVariable LocalDate date,
               @Valid @RequestBody Entry form) {
        service.entry(owner(auth), id, date, form.done());
    }

    @PostMapping("/notes")
    @ResponseStatus(CREATED)
    JsonNode note(Authentication auth, @Valid @RequestBody Note form) {
        return service.note(owner(auth), null, form);
    }

    @PutMapping("/notes/{id}")
    JsonNode updateNote(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Note form) {
        return service.note(owner(auth), id, form);
    }

    @PostMapping("/goals")
    @ResponseStatus(CREATED)
    JsonNode goal(Authentication auth, @Valid @RequestBody Goal form) {
        return service.goal(owner(auth), null, form);
    }

    @PutMapping("/goals/{id}")
    JsonNode updateGoal(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Goal form) {
        return service.goal(owner(auth), id, form);
    }

    @PostMapping("/focus")
    @ResponseStatus(CREATED)
    JsonNode focus(Authentication auth, @Valid @RequestBody Focus form) {
        return service.focus(owner(auth), form);
    }

    @PostMapping("/automations")
    @ResponseStatus(CREATED)
    JsonNode automation(Authentication auth, @Valid @RequestBody Automation form) {
        return service.automation(owner(auth), null, form);
    }

    @PutMapping("/automations/{id}")
    JsonNode updateAutomation(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Automation form) {
        return service.automation(owner(auth), id, form);
    }

    @PatchMapping("/notifications/{id}")
    JsonNode markRead(Authentication auth, @PathVariable UUID id, @Valid @RequestBody Read form) {
        return automations.markRead(owner(auth), id, form.read());
    }

    @PostMapping(path = "/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(CREATED)
    JsonNode upload(Authentication auth, @RequestParam(required = false) UUID taskId,
                    @RequestParam(required = false) UUID projectId, @RequestParam MultipartFile file) {
        return attachments.add(owner(auth), taskId, projectId, file);
    }

    @GetMapping("/attachments/{id}")
    ResponseEntity<byte[]> download(Authentication auth, @PathVariable UUID id) {
        var file = attachments.download(owner(auth), id);
        var disposition = ContentDisposition.attachment().filename(file.name(), StandardCharsets.UTF_8).build();
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "sandbox; default-src 'none'")
                .body(file.content());
    }
}
