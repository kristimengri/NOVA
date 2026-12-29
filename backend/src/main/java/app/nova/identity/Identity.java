package app.nova.identity;

import jakarta.validation.constraints.*;
import java.io.Serializable;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

final class Identity {
    private Identity() {}

    record SessionUser(UUID id, long version) implements Principal, Serializable {
        public String getName() { return id.toString(); }
    }
    record Profile(UUID id, String name, String email, boolean verified, String zone, String theme,
                   List<String> widgets, boolean notifications, boolean aiEnabled) {}
    record Registration(@NotBlank @Size(max=80) String name, @NotBlank @Email @Size(max=254) String email,
                        @NotBlank @Size(min=12,max=72) String password, @NotBlank @Size(max=64) String zone) {}
    record Login(@Email @NotBlank @Size(max=254) String email, @NotBlank @Size(max=72) String password) {}
    record Address(@Email @NotBlank @Size(max=254) String email) {}
    record Change(@NotBlank @Size(max=80) String name, @NotBlank @Size(max=64) String zone,
                  @NotNull @Pattern(regexp="dark|light") String theme,
                  @NotNull @Size(max=32) List<@NotNull @Pattern(regexp="[A-Za-z0-9_-]{1,40}") String> widgets,
                  @NotNull Boolean notifications) {}
    record Reset(@NotBlank @Size(max=100) String token, @NotBlank @Size(min=12,max=72) String password) {}
    record Verify(@NotBlank @Size(max=100) String token) {}
}
