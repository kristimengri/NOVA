package app.nova.identity;

import static org.springframework.http.HttpStatus.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.*;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class EmailChallenges {
    private final JdbcClient db;
    private final JavaMailSender mail;
    private final String origin;
    private final String sender;
    private final SecureRandom random = new SecureRandom();

    EmailChallenges(JdbcClient db, ObjectProvider<JavaMailSender> mail,
                    @Value("${nova.origin}") String origin, @Value("${nova.sender}") String sender) {
        this.db = db;
        this.mail = mail.getIfAvailable();
        this.origin = origin;
        this.sender = sender;
    }

    boolean configured() { return mail != null && !sender.isBlank(); }

    void requireMail() {
        if (!configured()) throw new ResponseStatusException(SERVICE_UNAVAILABLE, "Email delivery is not configured.");
    }

    void issue(Account user, String purpose) {
        requireMail();
        byte[] entropy = new byte[32];
        random.nextBytes(entropy);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(entropy);
        db.sql("""
            insert into challenges(owner_id,purpose,digest,expires_at) values (?,?,?,now()+interval '30 minutes')
            on conflict (owner_id,purpose) do update set digest=excluded.digest,
            expires_at=excluded.expires_at,created_at=now()
            """).params(user.id, purpose, digest(token)).update();
        SimpleMailMessage message = new SimpleMailMessage();
        message.setTo(user.email);
        message.setFrom(sender);
        message.setSubject(purpose.equals("reset") ? "Reset your NOVA password" : "Verify your NOVA email");
        message.setText("This link expires in 30 minutes. If you didn't request it, ignore this email.\n\n"
                + origin + "/#/" + purpose + "?token=" + token);
        try {
            mail.send(message);
        } catch (MailException ex) {
            throw new ResponseStatusException(SERVICE_UNAVAILABLE, "NOVA could not deliver the email.");
        }
    }

    UUID consume(String purpose, String token) {
        return db.sql("delete from challenges where purpose=? and digest=? and expires_at>now() returning owner_id")
                .params(purpose, digest(token)).query(UUID.class).optional()
                .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "Invalid or expired link."));
    }

    private static byte[] digest(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }
}
