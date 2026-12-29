package app.nova.identity;

import static app.nova.identity.Identity.*;
import static org.springframework.http.HttpStatus.*;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
class IdentityController {
    private final IdentityService identity;
    private final SecurityContextRepository sessions;
    private final CsrfTokenRepository tokens;

    IdentityController(IdentityService identity, SecurityContextRepository sessions, CsrfTokenRepository tokens) {
        this.identity = identity;
        this.sessions = sessions;
        this.tokens = tokens;
    }

    @GetMapping("/csrf") @ResponseStatus(NO_CONTENT)
    void csrf(CsrfToken token) { token.getToken(); }

    @PostMapping("/register") @ResponseStatus(CREATED)
    void register(@Valid @RequestBody Registration input) { identity.register(input); }

    @PostMapping("/login")
    Profile login(@Valid @RequestBody Login input, HttpServletRequest request, HttpServletResponse response) {
        var principal = identity.authenticate(input);
        var profile = identity.profile(principal.id());
        var previous = request.getSession(false);
        if (previous != null) previous.invalidate();
        var authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null,
                List.of(new SimpleGrantedAuthority("ROLE_OWNER")));
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        sessions.saveContext(context, request, response);
        tokens.saveToken(null, request, response);
        return profile;
    }

    @GetMapping("/me")
    Profile me(@AuthenticationPrincipal SessionUser user) { return identity.profile(user.id()); }

    @PutMapping("/me")
    Profile update(@AuthenticationPrincipal SessionUser user, @Valid @RequestBody Change input) {
        return identity.update(user.id(), input);
    }

    @PostMapping("/forgot") @ResponseStatus(ACCEPTED)
    void forgot(@Valid @RequestBody Address input) { identity.send(input, "reset"); }

    @PostMapping("/resend") @ResponseStatus(ACCEPTED)
    void resend(@Valid @RequestBody Address input) { identity.send(input, "verify"); }

    @PostMapping("/verify") @ResponseStatus(NO_CONTENT)
    void verify(@Valid @RequestBody Verify input) { identity.verify(input); }

    @PostMapping("/reset") @ResponseStatus(NO_CONTENT)
    void reset(@Valid @RequestBody Reset input) { identity.reset(input); }
}
