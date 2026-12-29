package app.nova.identity;

import static app.nova.identity.Identity.SessionUser;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.context.*;
import org.springframework.security.web.csrf.*;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class Security {
    @Bean
    PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }

    @Bean
    SecurityContextRepository sessions() { return new HttpSessionSecurityContextRepository(); }

    @Bean
    CsrfTokenRepository csrfTokens(@Value("${server.servlet.session.cookie.secure}") boolean secure) {
        var repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repository.setCookieCustomizer(cookie -> cookie.path("/").secure(secure).sameSite("Strict"));
        return repository;
    }

    @Bean
    SecurityFilterChain applicationFilterChain(HttpSecurity http, SecurityContextRepository sessions, CsrfTokenRepository tokens,
                                 StringRedisTemplate redis, JdbcClient db, IdentityService identity,
                                 @Value("${spring.session.data.redis.namespace}") String namespace) throws Exception {
        return http.securityContext(c -> c.securityContextRepository(sessions))
                .csrf(c -> c.csrfTokenRepository(tokens).csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
                .requestCache(c -> c.disable())
                .exceptionHandling(c -> c.authenticationEntryPoint((req,res,ex) -> reject(res,401,"Please sign in."))
                        .accessDeniedHandler((req,res,ex) -> reject(res,403,"Request not authorized. Refresh and retry.")))
                .authorizeHttpRequests(c -> c
                        .dispatcherTypeMatchers(DispatcherType.ERROR, DispatcherType.ASYNC).permitAll()
                        .requestMatchers("/actuator/health/**", "/actuator/prometheus", "/api/auth/csrf").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/register",
                                "/api/auth/forgot", "/api/auth/resend", "/api/auth/reset", "/api/auth/verify").permitAll()
                        .anyRequest().hasRole("OWNER"))
                .logout(c -> c.logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((req,res,auth) -> {
                            if (auth != null && auth.getPrincipal() instanceof SessionUser user) {
                                identity.audit(user.id(), "signed_out");
                            }
                            res.setStatus(204);
                        }))
                .addFilterBefore(new AccessFilter(redis, db, namespace), AuthorizationFilter.class)
                .build();
    }

    private static void reject(HttpServletResponse response, int status, String detail) throws IOException {
        response.setStatus(status);
        response.setContentType("application/problem+json");
        response.getWriter().write("{\"detail\":\"" + detail + "\"}");
    }

    private static final class AccessFilter extends OncePerRequestFilter {
        private static final DefaultRedisScript<Long> COUNTER = new DefaultRedisScript<>("""
                local n = redis.call('INCR', KEYS[1])
                if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
                return n
                """, Long.class);
        private final StringRedisTemplate redis;
        private final JdbcClient db;
        private final String namespace;

        AccessFilter(StringRedisTemplate redis, JdbcClient db, String namespace) {
            this.redis = redis;
            this.db = db;
            this.namespace = namespace;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            var auth = SecurityContextHolder.getContext().getAuthentication();
            if (auth != null && auth.getPrincipal() instanceof SessionUser user) {
                boolean valid = db.sql("""
                    select exists(select 1 from users u join workspaces w on w.owner_id=u.id
                    join workspace_members m on m.workspace_id=w.id and m.user_id=u.id
                    where u.id=? and u.session_version=? and m.role='OWNER')
                    """).params(user.id(), user.version()).query(Boolean.class).single();
                if (!valid) {
                    var session = req.getSession(false);
                    if (session != null) session.invalidate();
                    SecurityContextHolder.clearContext();
                    reject(res, 401, "Session expired.");
                    return;
                }
            }
            if (req.getRequestURI().startsWith("/api/")) {
                boolean signingIn = req.getRequestURI().startsWith("/api/auth/") && "POST".equals(req.getMethod());
                String subject = signingIn || auth == null || !(auth.getPrincipal() instanceof SessionUser)
                        ? req.getRemoteAddr() : auth.getName();
                String bucket = signingIn ? switch (req.getServletPath()) {
                    case "/api/auth/login" -> "login";
                    case "/api/auth/register" -> "register";
                    case "/api/auth/forgot", "/api/auth/resend" -> "mail";
                    default -> "challenge";
                } : "api";
                String key = namespace + ":rate:" + bucket + ":" + subject;
                Long count = redis.execute(COUNTER, List.of(key));
                if (count == null || count > (signingIn ? 20 : 600)) {
                    res.setHeader("Retry-After", "60");
                    reject(res, 429, "Too many requests. Retry in one minute.");
                    return;
                }
            }
            chain.doFilter(req,res);
        }
    }
}
