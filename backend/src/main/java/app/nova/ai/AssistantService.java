package app.nova.ai;

import static app.nova.ai.ConversationStore.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import org.slf4j.*;
import org.springframework.ai.chat.model.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import reactor.core.publisher.Flux;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Service
class AssistantService {
    private static final Logger log = LoggerFactory.getLogger(AssistantService.class);
    private final ChatModel model;
    private final ConversationStore store;
    private final ObjectMapper json;

    AssistantService(ObjectProvider<ChatModel> model, ConversationStore store, ObjectMapper json) {
        this.model = model.getIfAvailable();
        this.store = store;
        this.json = json;
    }

    StreamingResponseBody respond(UUID owner, Question input) {
        if (model == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"Assistant not configured.");
        Turn turn = store.begin(owner,input);
        return out -> stream(turn,out);
    }

    private void stream(Turn turn, OutputStream out) throws IOException {
        boolean saved = false;
        var text = new StringBuilder();
        Proposal draft = null;
        Integer usage = null;
        var chunks = Flux.defer(() -> model.stream(turn.prompt()))
                .timeout(Duration.ofSeconds(65)).onErrorMap(err -> new ProviderError());
        try (var responses = chunks.toStream(1)) {
            event(out,"thread",Map.of("id",turn.thread()));
            var iterator = responses.iterator();
            while (iterator.hasNext()) {
                ChatResponse chunk = iterator.next();
                var count = chunk.getMetadata().getUsage();
                if (count != null && count.getTotalTokens() != null && count.getTotalTokens() > 0) usage = count.getTotalTokens();
                if (chunk.getResult() == null) continue;
                var output = chunk.getResult().getOutput();
                for (var call : output.getToolCalls()) {
                    if (draft != null || !AssistantModel.TOOL.equals(call.name()) || call.arguments() == null
                            || call.arguments().length() > 10000) throw new ProviderError();
                    draft = json.readValue(call.arguments(), Proposal.class);
                    if (draft == null) throw new ProviderError();
                }
                String token = output.getText();
                if (token == null || token.isEmpty()) continue;
                if (text.length() + token.length() > 32000) throw new ProviderError();
                text.append(token);
                event(out,"token",Map.of("text",token));
            }
            if (text.toString().isBlank()) {
                if (draft == null) throw new ProviderError();
                text.setLength(0);
                text.append("Review this task before adding it.");
                event(out,"token",Map.of("text",text.toString()));
            }
            UUID message = store.complete(turn,text.toString(),draft,usage);
            saved = true;
            event(out,"done",Map.of("id",message));
        } catch (ProviderError | JacksonException | ResponseStatusException e) {
            log.warn("Assistant response rejected: {}", e.getClass().getSimpleName());
            event(out,"error",Map.of("detail","Assistant response unavailable or invalid. No task was created."));
        } finally {
            if (!saved) store.failed(turn);
        }
    }

    private void event(OutputStream out, String type, Object payload) throws IOException {
        out.write(("event: " + type + "\ndata: " + json.writeValueAsString(payload) + "\n\n")
                .getBytes(StandardCharsets.UTF_8));
        out.flush();
    }

    private static final class ProviderError extends RuntimeException {}
}
