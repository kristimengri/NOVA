package app.nova.ai;

import static app.nova.ai.ConversationStore.*;
import jakarta.validation.Valid;
import java.security.Principal;
import java.util.*;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
@RequestMapping("/api/ai")
class AssistantController {
    private final AssistantService assistant;
    private final ConversationStore store;
    AssistantController(AssistantService assistant, ConversationStore store) {
        this.assistant = assistant;
        this.store = store;
    }

    @GetMapping("/conversations")
    List<Conversation> conversations(Principal actor) { return store.list(UUID.fromString(actor.getName())); }

    @GetMapping("/conversations/{id}")
    List<Message> messages(Principal actor, @PathVariable UUID id) {
        return store.history(UUID.fromString(actor.getName()),id);
    }

    @PostMapping(value="/chat",produces=MediaType.TEXT_EVENT_STREAM_VALUE)
    StreamingResponseBody chat(Principal actor, @Valid @RequestBody Question input) {
        return assistant.respond(UUID.fromString(actor.getName()),input);
    }

    @PostMapping("/messages/{id}/confirm")
    Object confirm(Principal actor, @PathVariable UUID id) { return store.confirm(UUID.fromString(actor.getName()),id); }
}
