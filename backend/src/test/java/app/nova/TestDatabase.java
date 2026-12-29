package app.nova;

import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

public final class TestDatabase {
    private static final DriverManagerDataSource SOURCE = initialize();
    private TestDatabase() {}
    public static DriverManagerDataSource source() { return SOURCE; }

    private static DriverManagerDataSource initialize() {
        String url = System.getenv("NOVA_IT_DB_URL");
        if (url != null) return new DriverManagerDataSource(url, System.getenv("NOVA_IT_DB_USER"),
                System.getenv("NOVA_IT_DB_PASSWORD"));
        var postgres = new PostgreSQLContainer("postgres:17-alpine");
        postgres.start();
        return new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
    }
}
