package app.nova.ai;

import static org.springframework.http.HttpStatus.*;
import app.nova.LiveRefresh;
import app.nova.work.TaskCreator;
import jakarta.validation.Validator;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Service
@Transactional
class ConversationStore {
    record Question(UUID conversationId, @NotBlank @Size(max=4000) String message) {}
    record Conversation(UUID id, String title, Instant createdAt) {}
    record Proposal(@NotBlank @Size(max=160) @Pattern(regexp="[^\\p{Cntrl}]+") String title,
                    @NotNull @Size(max=4000) String description,
                    @NotNull @Pattern(regexp="low|medium|high") String priority, LocalDate dueDate, UUID projectId) {}
    record Message(UUID id, String role, String content, Instant createdAt, Proposal proposal, boolean confirmed) {}
    record Turn(UUID owner, UUID thread, UUID request, Prompt prompt) {}

    private final JdbcClient db;
    private final ObjectMapper json;
    private final ContextSearch context;
    private final TaskCreator tasks;
    private final Validator validation;
    private final ApplicationEventPublisher events;
    private final int limit;
    private final String model;

    ConversationStore(JdbcClient db, ObjectMapper json, ContextSearch context, TaskCreator tasks,
                      Validator validation, ApplicationEventPublisher events,
                      @Value("${nova.ai.daily-limit}") int limit, @Value("${nova.ai.model}") String model) {
        this.db = db;
        this.json = json;
        this.context = context;
        this.tasks = tasks;
        this.validation = validation;
        this.events = events;
        this.limit = limit;
        this.model = model;
    }

    @Transactional(readOnly=true)
    List<Conversation> list(UUID owner) {
        return db.sql("select id,title,created_at from ai_conversations where owner_id=? order by updated_at desc limit 100")
                .param(owner).query((rs,i) -> new Conversation(rs.getObject(1,UUID.class),rs.getString(2),
                        rs.getTimestamp(3).toInstant())).list();
    }

    @Transactional(readOnly=true)
    List<Message> history(UUID owner, UUID thread) {
        requireThread(owner,thread);
        return db.sql("""
            select id,role,content,created_at,proposal,confirmed from ai_messages
            where owner_id=? and conversation_id=? order by created_at desc,id desc limit 200
            """).params(owner,thread).query((rs,i) -> new Message(rs.getObject(1,UUID.class),rs.getString(2),
                rs.getString(3),rs.getTimestamp(4).toInstant(),
                rs.getString(5) == null ? null : json.readValue(rs.getString(5), Proposal.class),
                rs.getBoolean(6))).list().reversed();
    }

    Turn begin(UUID owner, Question question) {
        ZoneId zone = ZoneId.of(db.sql("select zone from users where id=? for update")
                .param(owner).query(String.class).single());
        if (db.sql("select count(*) from ai_usage where owner_id=? and created_at>now()-interval '24 hours'")
                .param(owner).query(Integer.class).single() >= limit) {
            throw new ResponseStatusException(TOO_MANY_REQUESTS, "Daily assistant limit reached.");
        }
        db.sql("update ai_usage set status='failed' where owner_id=? and status='pending' and created_at<now()-interval '2 minutes'")
                .param(owner).update();
        if (db.sql("select exists(select 1 from ai_usage where owner_id=? and status='pending')")
                .param(owner).query(Boolean.class).single()) {
            throw new ResponseStatusException(CONFLICT,"An assistant response is in progress.");
        }
        UUID thread = question.conversationId();
        if (thread == null) {
            thread = db.sql("insert into ai_conversations(owner_id,title) values (?,left(?,90)) returning id")
                    .params(owner, question.message().strip().replaceAll("\\s+"," ")).query(UUID.class).single();
        } else requireThread(owner,thread);
        var prompt = context.prompt(owner, thread, question.message(), zone);
        UUID request = db.sql("""
            insert into ai_messages(owner_id,conversation_id,role,content) values (?,?,'user',?) returning id
            """).params(owner,thread,question.message()).query(UUID.class).single();
        db.sql("insert into ai_usage(owner_id,request_id,model) values (?,?,?)").params(owner,request,model).update();
        db.sql("update ai_conversations set updated_at=now() where owner_id=? and id=?").params(owner,thread).update();
        return new Turn(owner,thread,request,prompt);
    }

    UUID complete(Turn turn, String text, Proposal proposal, Integer tokens) {
        if (proposal != null) check(turn.owner(),proposal);
        if (db.sql("update ai_usage set status='succeeded',tokens=? where owner_id=? and request_id=? and status='pending'")
                .params(tokens,turn.owner(),turn.request()).update() != 1) {
            throw new ResponseStatusException(CONFLICT,"Assistant request expired.");
        }
        UUID id = db.sql("""
            insert into ai_messages(owner_id,conversation_id,role,content,proposal)
            values (?,?,'assistant',?,?::jsonb) returning id
            """).params(turn.owner(),turn.thread(),text,proposal == null ? null : json.writeValueAsString(proposal))
                .query(UUID.class).single();
        if (proposal != null && db.sql("""
            insert into notifications(owner_id,title,body)
            select owner_id,'Task awaiting confirmation',? from preferences where owner_id=? and notifications
            """).params(proposal.title(),turn.owner()).update() == 1) events.publishEvent(new LiveRefresh(turn.owner()));
        return id;
    }

    void failed(Turn turn) {
        db.sql("update ai_usage set status='failed' where owner_id=? and request_id=? and status='pending'")
                .params(turn.owner(),turn.request()).update();
    }

    Object confirm(UUID owner, UUID message) {
        var row = db.sql("""
            select proposal,confirmed from ai_messages where owner_id=? and id=? and role='assistant'
            and proposal is not null for update
            """).params(owner,message).query((rs,i) -> Map.entry(json.readValue(rs.getString(1),Proposal.class),
                rs.getBoolean(2))).optional().orElseThrow(() -> new ResponseStatusException(NOT_FOUND,"Proposal not found."));
        if (row.getValue()) throw new ResponseStatusException(CONFLICT,"Already confirmed.");
        Proposal p = row.getKey();
        check(owner,p);
        var saved = tasks.createSuggested(owner,p.title(),p.description(),p.priority(),p.dueDate(),p.projectId());
        db.sql("update ai_messages set confirmed=true where owner_id=? and id=?").params(owner,message).update();
        return saved;
    }

    private void requireThread(UUID owner, UUID thread) {
        if (!db.sql("select exists(select 1 from ai_conversations where owner_id=? and id=?)")
                .params(owner,thread).query(Boolean.class).single()) {
            throw new ResponseStatusException(NOT_FOUND,"Conversation not found.");
        }
    }

    private void check(UUID owner, Proposal proposal) {
        if (!validation.validate(proposal).isEmpty() || (proposal.projectId() != null &&
                !db.sql("select exists(select 1 from projects where owner_id=? and id=? and status<>'archived')")
                        .params(owner,proposal.projectId()).query(Boolean.class).single())) {
            throw new ResponseStatusException(UNPROCESSABLE_CONTENT,"Invalid proposal or unavailable project.");
        }
    }
}
