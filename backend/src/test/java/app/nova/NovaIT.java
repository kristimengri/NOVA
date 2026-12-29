package app.nova;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.net.*;
import java.net.http.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.containers.GenericContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "management.server.port=0", "nova.require-verification=true", "nova.sender=test@example.invalid",
        "server.servlet.session.cookie.secure=false", "springdoc.api-docs.enabled=true"})
class NovaIT {
    @LocalServerPort int port;
    @MockitoBean JavaMailSender mail;
    @Autowired JdbcClient db;
    @Autowired ObjectMapper json;
    @Autowired StringRedisTemplate redis;
    @Value("${spring.session.data.redis.namespace}") String namespace;
    static final ProviderFixture provider = new ProviderFixture();

    @AfterAll static void stopProvider() { provider.close(); }

    @DynamicPropertySource
    static void services(DynamicPropertyRegistry registry) {
        var postgres = TestDatabase.source();
        registry.add("DB_URL", postgres::getUrl);
        registry.add("DB_USER", postgres::getUsername);
        registry.add("DB_PASSWORD", postgres::getPassword);
        if (System.getenv("NOVA_IT_DB_URL") != null) {
            for (String key : List.of("REDIS_HOST","REDIS_PORT","REDIS_PASSWORD")) {
                registry.add(key, () -> Objects.requireNonNull(System.getenv("NOVA_IT_" + key), key));
            }
        } else {
            var password = UUID.randomUUID().toString();
            var redis = new GenericContainer<>("redis:8-alpine").withExposedPorts(6379)
                    .withCommand("redis-server", "--requirepass", password);
            redis.start();
            registry.add("REDIS_HOST", redis::getHost);
            registry.add("REDIS_PORT", () -> redis.getMappedPort(6379));
            registry.add("REDIS_PASSWORD", () -> password);
        }
        String namespace = "nova:it:" + UUID.randomUUID();
        registry.add("SESSION_NAMESPACE", () -> namespace);
        registry.add("nova.ai.enabled", () -> true);
        registry.add("nova.ai.base-url", provider::base);
        registry.add("nova.ai.key", () -> UUID.randomUUID().toString());
        registry.add("nova.ai.model", () -> "fixture-model");
        registry.add("nova.ai.daily-limit", () -> 2);
    }

    class Browser {
        final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        final HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build();
        final String email = UUID.randomUUID() + "@example.invalid";
        final String password = UUID.randomUUID().toString();

        String request(String method, String path, Object body, int status) throws Exception {
            var req = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
            cookies.getCookieStore().getCookies().stream().filter(c -> "XSRF-TOKEN".equals(c.getName()))
                    .findFirst().ifPresent(c -> req.header("X-XSRF-TOKEN",c.getValue()));
            req.header("Content-Type","application/json").method(method, body == null
                    ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)));
            var res = client.send(req.build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(status, res.statusCode(), () -> method + " " + path + ": " + res.body().substring(0,Math.min(300,res.body().length())));
            return res.body();
        }

        JsonNode get(String path) throws Exception { return json.readTree(request("GET",path,null,200)); }
        String create(String collection, Map<String,?> data) throws Exception {
            JsonNode saved = json.readTree(request("POST","/api/" + collection,data,201));
            assertFalse(saved.has("ownerId"));
            assertFalse(saved.has("owner_id"));
            return UUID.fromString(saved.get("id").asString()).toString();
        }
        void csrf() throws Exception { request("GET","/api/auth/csrf",null,204); }

        String challenge() {
            var letter = ArgumentCaptor.forClass(SimpleMailMessage.class);
            verify(mail, atLeastOnce()).send(letter.capture());
            var message = letter.getValue();
            assertArrayEquals(new String[]{email},message.getTo());
            return Objects.requireNonNull(message.getText()).split("token=")[1];
        }

        void register() throws Exception {
            csrf();
            request("POST","/api/auth/register",Map.of("name","Ada","email",email,
                    "password",password,"zone","Europe/Oslo"),201);
        }

        JsonNode login(String secret) throws Exception {
            var result = json.readTree(request("POST","/api/auth/login",Map.of("email",email,"password",secret),200));
            csrf();
            return result;
        }

        JsonNode join() throws Exception {
            register();
            request("POST","/api/auth/verify",Map.of("token",challenge()),204);
            return login(password);
        }
    }

    @Test
    void workspaceRelationshipsHistoryAndIsolation() throws Exception {
            var ada = new Browser();
            String owner = ada.join().get("id").asString();
            var grace = new Browser();
            grace.join();
            String project = ada.create("projects", Map.of("title","Launch","tags",List.of("site")));
            assertEquals(0,grace.get("/api/projects").size());
            grace.request("DELETE","/api/projects/" + project,null,404);
            grace.request("POST","/api/tasks",Map.of("title","Not mine","projectId",project),404);
            ada.create("automations", Map.of("title","Review","trigger","task_done","condition","high",
                    "action","notify","enabled",true));
            String task = ada.create("tasks",Map.of("title","Landing page","projectId",project));
            var done = Map.of("title","Publish","priority","high","status","done","recurrence","weekly",
                    "dueDate","2030-01-01","projectId",project);
            grace.request("PUT","/api/tasks/" + task,done,404);
            ada.request("PUT","/api/tasks/" + task,done,200);
            ada.request("PUT","/api/tasks/" + task,done,200);
            assertEquals(2,ada.get("/api/tasks?q=Publish").size());
            assertEquals(1,ada.get("/api/tasks?size=1&page=1").size());
            assertEquals(1,db.sql("select count(*) from task_completions where owner_id=?")
                    .param(UUID.fromString(owner)).query(Integer.class).single());
            assertEquals("success",ada.get("/api/executions").get(0).get("status").asString());
            var alerts = ada.get("/api/notifications");
            assertEquals(1,alerts.size());
            String alert = "/api/notifications/" + alerts.get(0).get("id").asString();
            grace.request("PATCH",alert,Map.of("read",true),404);
            ada.request("PATCH",alert,Map.of("read",true),200);
            assertTrue(ada.get("/api/notifications").get(0).get("read").asBoolean());
            String folder = ada.create("folders",Map.of("title","Design"));
            ada.create("notes",Map.of("title","Notes","kind","meeting","folderId",folder,"projectId",project,
                    "body","<b>Review</b><script>bad()</script>"));
            assertFalse(ada.get("/api/notes").get(0).get("body").asString().contains("script"));
            ada.create("goals",Map.of("title","Release","period","monthly","progress",1,"target",3,"taskId",task));
            String habit = ada.create("habits",Map.of("title","Write"));
            ada.request("PUT","/api/habits/" + habit + "/entries/2025-01-01",Map.of("done",true),204);
            assertEquals(1,ada.get("/api/habits").get(0).get("dates").size());
            ada.create("events",Map.of("title","Launch","startAt","2030-01-01T10:00:00+01:00",
                    "endAt","2030-01-01T12:00:00+01:00","projectId",project));
            ada.create("focus",Map.of("taskId",task,"kind","work","minutes",5,"startAt",Instant.now().minusSeconds(360).toString()));
            for (String type : List.of("notes","goals","habits","events","tasks","focus","executions","notifications")) {
                assertTrue(ada.get("/api/" + type).size() > 0, type);
                assertEquals(0,grace.get("/api/" + type).size(), type);
            }
    }

    @Test
    void streamedProposalUsesPrivateContextAndRequiresOneConfirmation() throws Exception {
        var ada = new Browser();
        ada.join();
        var grace = new Browser();
        grace.join();
        ada.create("notes",Map.of("title","Release","kind","note","body","Run editorial review"));
        ada.create("events",Map.of("title","Review meeting","startAt",Instant.now().minusSeconds(300).toString(),
                "endAt",Instant.now().plusSeconds(300).toString()));
        grace.create("notes",Map.of("title","Release","kind","note","body","Other private record"));
        var input = Map.of("message","Summarize release notes and today's schedule, include focus trends and create a task");
        String stream = ada.request("POST","/api/ai/chat",input,200);
        assertTrue(stream.contains("event: token") && stream.contains("event: done"),stream);
        assertTrue(provider.request.contains("Run editorial review"));
        assertTrue(provider.request.contains("Review meeting"));
        assertTrue(provider.request.contains("focus minutes"));
        assertFalse(provider.request.contains("Other private record"));
        assertTrue(provider.request.contains("\"propose_task\""));
        String thread = ada.get("/api/ai/conversations").get(0).get("id").asString();
        String path = "/api/ai/conversations/" + thread;
        grace.request("GET",path,null,404);
        var messages = ada.get(path);
        assertEquals(2,messages.size());
        var answer = messages.get(1);
        assertEquals("Editorial review",answer.get("proposal").get("title").asString());
        assertEquals(0,ada.get("/api/tasks").size());
        String confirm = "/api/ai/messages/" + answer.get("id").asString() + "/confirm";
        grace.request("POST",confirm,null,404);
        ada.request("POST",confirm,null,200);
        ada.request("POST",confirm,null,409);
        assertEquals(1,ada.get("/api/tasks").size());
        assertTrue(ada.get(path).get(1).get("confirmed").asBoolean());
        String failure = ada.request("POST","/api/ai/chat",Map.of("conversationId",thread,"message","failure-case"),200);
        assertTrue(failure.contains("event: error") && !failure.contains("event: done"),failure);
        ada.request("POST","/api/ai/chat",input,429);
        assertEquals(1,ada.get("/api/tasks").size());
    }

    @Test
    void csrfVerificationSettingsRecoveryAndLogout() throws Exception {
        var browser = new Browser();
        browser.request("GET","/api/auth/me",null,401);
        browser.request("POST","/api/auth/register",Map.of(),403);
        browser.csrf();
        browser.request("POST","/api/auth/register",Map.of("name","Ada","email",browser.email,
                "zone","UTC","password","🚀".repeat(6)),400);
        browser.register();
        var credentials = Map.of("email",browser.email,"password",browser.password);
        browser.request("POST","/api/auth/login",credentials,403);
        var verify = Map.of("token",browser.challenge());
        browser.request("POST","/api/auth/verify",verify,204);
        browser.request("POST","/api/auth/verify",verify,400);
        assertTrue(browser.login(browser.password).get("verified").asBoolean());
        var sessions = redis.keys(namespace + ":sessions:*");
        assertFalse(sessions.isEmpty());
        long ttl = redis.getExpire(sessions.iterator().next());
        assertTrue(ttl > 0 && ttl <= 1800);
        browser.request("PUT","/api/auth/me",Map.of("name","Ada L","zone","UTC","widgets", List.of("events"),
                "theme","light","notifications",false),200);
        var account = browser.get("/api/auth/me");
        assertEquals("Ada L",account.get("name").asString());
        assertEquals("events",account.get("widgets").get(0).asString());
        assertFalse(account.has("passwordHash"));
        assertTrue(browser.get("/v3/api-docs").get("paths").has("/api/auth/me"));
        browser.request("POST","/api/auth/forgot",Map.of("email",browser.email),202);
        var replacement = UUID.randomUUID().toString();
        var reset = Map.of("token",browser.challenge(),"password",replacement);
        var recovery = new Browser();
        recovery.csrf();
        recovery.request("POST","/api/auth/reset",reset,204);
        recovery.request("POST","/api/auth/reset",reset,400);
        browser.request("GET","/api/auth/me",null,401);
        browser.csrf();
        browser.request("POST","/api/auth/login",credentials,401);
        browser.login(replacement);
        browser.request("POST","/api/auth/logout",null,204);
        browser.request("GET","/api/auth/me",null,401);
    }
}
