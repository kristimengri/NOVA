package app.nova;

import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.*;
import tools.jackson.databind.json.JsonMapper;

/** Local HTTP contract fixture; the application still uses the real Spring AI adapter. */
final class ProviderFixture implements AutoCloseable {
    private final HttpServer server;
    volatile String request;

    ProviderFixture() {
        try {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        server.createContext("/v1/chat/completions", exchange -> {
            try (exchange) {
                request = new String(exchange.getRequestBody().readAllBytes(),StandardCharsets.UTF_8);
                if (request.contains("failure-case")) {
                    exchange.sendResponseHeaders(503,-1);
                    return;
                }
                var json = JsonMapper.builder().build();
                String args = """
                        {"title":"Editorial review","description":"Review the release","priority":"high","dueDate":null,"projectId":null}
                        """;
                var action = Map.of("index",0,"type","function","id","call_1",
                        "function",Map.of("name","propose_task","arguments",args));
                var chunks = List.of(Map.of("role","assistant","content","Please review."),
                        Map.of("tool_calls",List.of(action)),Map.of());
                exchange.getResponseHeaders().set("Content-Type","text/event-stream");
                exchange.sendResponseHeaders(200,0);
                var out = exchange.getResponseBody();
                for (int i=0;i<chunks.size();i++) {
                    var choice = new HashMap<String,Object>();
                    choice.put("index",0);
                    choice.put("delta",chunks.get(i));
                    choice.put("finish_reason", i==2 ? "tool_calls" : null);
                    var body = Map.of("id","chatcmpl-test","created",1700000000,"object","chat.completion.chunk",
                            "model","fixture-model","choices",List.of(choice));
                    out.write(("data: " + json.writeValueAsString(body) + "\n\n").getBytes(StandardCharsets.UTF_8));
                    out.flush();
                }
                out.write("data: [DONE]\n\n".getBytes(StandardCharsets.UTF_8));
            }
        });
        server.start();
    }

    String base() { return "http://127.0.0.1:" + server.getAddress().getPort() + "/v1"; }
    public void close() { server.stop(0); }
}
