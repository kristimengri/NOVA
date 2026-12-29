package app.nova.identity;

import static app.nova.identity.Identity.*;
import static org.springframework.http.HttpStatus.*;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional
class IdentityService {
    private final Accounts accounts;
    private final JdbcClient db;
    private final PasswordEncoder encoder;
    private final EmailChallenges challenges;
    private final boolean requireVerification;
    private final boolean aiEnabled;
    private final String missingAccountHash;

    IdentityService(Accounts accounts, JdbcClient db, PasswordEncoder encoder, EmailChallenges challenges,
                    @Value("${nova.require-verification}") boolean requireVerification,
                    @Value("${nova.ai.enabled}") boolean aiEnabled) {
        this.accounts = accounts;
        this.db = db;
        this.encoder = encoder;
        this.challenges = challenges;
        this.requireVerification = requireVerification;
        this.aiEnabled = aiEnabled;
        this.missingAccountHash = encoder.encode(UUID.randomUUID().toString());
    }

    void register(Registration input) {
        if (requireVerification) challenges.requireMail();
        String email = input.email().toLowerCase(Locale.ROOT);
        Account account = new Account(email, input.name().strip(), hash(input.password()), zone(input.zone()));
        if (accounts.findByEmail(email).isPresent()) {
            throw new ResponseStatusException(CONFLICT, "Unable to register this address.");
        }
        accounts.saveAndFlush(account);
        db.sql("insert into preferences(owner_id) values (?)").param(account.id).update();
        UUID workspace = db.sql("insert into workspaces(owner_id,title) values (?,'Personal') returning id")
                .param(account.id).query(UUID.class).single();
        db.sql("insert into workspace_members(workspace_id,user_id,role) values (?,?,'OWNER')")
                .params(workspace, account.id).update();
        if (challenges.configured()) challenges.issue(account, "verify");
        audit(account.id, "registered");
    }

    SessionUser authenticate(Login input) {
        var found = accounts.findByEmail(input.email().toLowerCase(Locale.ROOT));
        if (input.password().getBytes(StandardCharsets.UTF_8).length > 72 ||
                !encoder.matches(input.password(), found.map(a -> a.passwordHash).orElse(missingAccountHash))
                || found.isEmpty()) {
            throw new ResponseStatusException(UNAUTHORIZED, "Incorrect email or password.");
        }
        Account user = found.get();
        if (requireVerification && !user.verified) {
            throw new ResponseStatusException(FORBIDDEN, "Verify your email before signing in.");
        }
        audit(user.id, "signed_in");
        return new SessionUser(user.id, user.sessionVersion);
    }

    @Transactional(readOnly = true)
    Profile profile(UUID id) {
        Account user = accounts.findById(id).orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED));
        return db.sql("select theme,widgets,notifications from preferences where owner_id=?").param(id)
                .query((rs, n) -> new Profile(id, user.name, user.email, user.verified, user.zone,
                        rs.getString(1), Arrays.asList((String[]) rs.getArray(2).getArray()),
                        rs.getBoolean(3), aiEnabled)).single();
    }

    Profile update(UUID id, Change input) {
        Account user = accounts.forUpdate(id).orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED));
        user.name = input.name().strip();
        user.zone = zone(input.zone());
        db.sql("update preferences set theme=?,widgets=?::text[],notifications=?,updated_at=now() where owner_id=?")
                .params(input.theme(), input.widgets().toArray(String[]::new), input.notifications(), id).update();
        audit(id, "settings_changed");
        return profile(id);
    }

    void send(Address input, String purpose) {
        challenges.requireMail();
        accounts.findByEmail(input.email().toLowerCase(Locale.ROOT))
                .filter(a -> !a.verified || !purpose.equals("verify"))
                .ifPresent(a -> challenges.issue(a, purpose));
    }

    void reset(Reset input) {
        UUID id = challenges.consume("reset", input.token());
        Account user = accounts.forUpdate(id).orElseThrow();
        user.passwordHash = hash(input.password());
        user.sessionVersion++;
        audit(id, "password_reset");
    }

    void verify(Verify input) {
        UUID id = challenges.consume("verify", input.token());
        accounts.forUpdate(id).orElseThrow().verified = true;
        audit(id, "email_verified");
    }

    void audit(UUID id, String event) {
        db.sql("insert into identity_audit(owner_id,event) values (?,?)").params(id, event).update();
    }

    private String hash(String password) {
        if (password.codePointCount(0, password.length()) < 12) {
            throw new ResponseStatusException(BAD_REQUEST, "Password must have at least 12 characters.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(BAD_REQUEST, "Password must fit in 72 UTF-8 bytes.");
        }
        return encoder.encode(password);
    }

    private static String zone(String value) {
        if (!ZoneId.getAvailableZoneIds().contains(value)) {
            throw new ResponseStatusException(BAD_REQUEST, "Use a valid IANA time zone.");
        }
        return value;
    }
}
