package app.nova.identity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
class Account {
    @Id UUID id;
    String email;
    String name;
    String passwordHash;
    boolean verified;
    String zone;
    long sessionVersion;
    Instant updatedAt;

    protected Account() {}

    Account(String email, String name, String hash, String zone) {
        this.id = UUID.randomUUID();
        this.email = email;
        this.name = name;
        this.passwordHash = hash;
        this.zone = zone;
        this.updatedAt = Instant.now();
    }

    @PreUpdate
    void touch() { updatedAt = Instant.now(); }
}
