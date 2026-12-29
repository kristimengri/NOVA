package app.nova;

import java.io.IOException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.*;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Configuration
@EnableWebSocket
class LiveChannel extends TextWebSocketHandler implements WebSocketConfigurer {
    private static final Logger log = LoggerFactory.getLogger(LiveChannel.class);
    private final String topic;
    private final Set<WebSocketSession> clients = ConcurrentHashMap.newKeySet();
    private final StringRedisTemplate redis;
    private final String origin;

    LiveChannel(StringRedisTemplate redis, @Value("${nova.origin}") String origin,
                @Value("${spring.session.data.redis.namespace}") String namespace) {
        this.redis = redis;
        this.origin = origin;
        this.topic = namespace + ":refresh";
    }

    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(this, "/api/live").setAllowedOrigins(origin);
    }

    public void afterConnectionEstablished(WebSocketSession client) throws IOException {
        if (client.getPrincipal() == null) client.close(CloseStatus.POLICY_VIOLATION);
        else clients.add(client);
    }

    public void afterConnectionClosed(WebSocketSession client, CloseStatus status) { clients.remove(client); }

    @TransactionalEventListener
    public void publish(LiveRefresh event) {
        redis.convertAndSend(topic, event.ownerId().toString());
    }

    @Bean
    RedisMessageListenerContainer liveMessages() {
        var container = new RedisMessageListenerContainer();
        container.setConnectionFactory(redis.getRequiredConnectionFactory());
        container.addMessageListener((message, pattern) -> {
            for (var client : clients) {
                if (!client.getPrincipal().getName().equals(message.toString())) continue;
                synchronized (client) {
                    try {
                        if (client.isOpen()) client.sendMessage(new TextMessage("refresh"));
                    } catch (IOException | IllegalStateException e) {
                        clients.remove(client);
                        log.warn("Live update disconnected; refresh required");
                    }
                }
            }
        }, new ChannelTopic(topic));
        return container;
    }
}
