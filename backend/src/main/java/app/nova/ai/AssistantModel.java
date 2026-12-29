package app.nova.ai;

import java.net.URI;
import java.time.Duration;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.openai.*;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.*;

@Configuration
class AssistantModel {
    static final String TOOL = "propose_task";

    @Bean
    @ConditionalOnProperty(name="nova.ai.enabled", havingValue="true")
    ChatModel chatModel(@Value("${nova.ai.key}") String key, @Value("${nova.ai.model}") String model,
                        @Value("${nova.ai.base-url}") URI base) {
        if (key.isBlank() || model.isBlank() || model.length() > 160 || base.getHost() == null ||
                (!"https".equals(base.getScheme()) && !("http".equals(base.getScheme())
                        && ("localhost".equals(base.getHost()) || "127.0.0.1".equals(base.getHost()))))) {
            throw new IllegalArgumentException("Set AI_MODEL, AI_API_KEY and an HTTPS or loopback AI_BASE_URL");
        }
        var options = OpenAiChatOptions.builder().model(model).apiKey(key).baseUrl(base.toString())
                .maxCompletionTokens(2048).maxRetries(0).timeout(Duration.ofSeconds(60))
                .streamUsage(true).parallelToolCalls(false).toolCallbacks(new ProposalSchema()).build();
        return OpenAiChatModel.builder().options(options).build();
    }

    // The streaming adapter only publishes this schema. No model callback has write authority.
    private static final class ProposalSchema implements ToolCallback {
        public ToolDefinition getToolDefinition() {
            return ToolDefinition.builder().name(TOOL).description("Draft one task for review, without creating it.")
                    .inputSchema("""
                        {"type":"object","additionalProperties":false,
                         "properties":{"title":{"type":"string","maxLength":160},
                          "description":{"type":"string","maxLength":4000},
                          "priority":{"type":"string","enum":["low","medium","high"]},
                          "dueDate":{"type":["string","null"],"format":"date"},
                          "projectId":{"type":["string","null"],"format":"uuid"}},
                         "required":["title","description","priority","dueDate","projectId"]}
                        """).build();
        }

        public String call(String input) {
            throw new UnsupportedOperationException("A signed-in user must confirm a saved proposal.");
        }
    }
}
