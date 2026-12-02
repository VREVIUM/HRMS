package com.vrevium.hris.config;

import jakarta.annotation.PostConstruct;
import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.Statement;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;

@Configuration
@Profile("!test")
public class DatabaseInitializer {

    private final DataSource dataSource;

    @Autowired
    public DatabaseInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @PostConstruct
    public void init() {
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {
            // Create schema_meta table as minimal Flyway-like migration tracking
            stmt.execute("""
                CREATE TABLE IF NOT EXISTS schema_meta (
                    version VARCHAR(50) PRIMARY KEY,
                    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    description VARCHAR(255) NOT NULL
                )
                """);
            // Insert initial version row
            stmt.execute("""
                INSERT INTO schema_meta (version, description)
                VALUES ('1.0.0', 'Phase 1 foundation migration')
                ON CONFLICT (version) DO NOTHING
                """);
        } catch (Exception e) {
            throw new RuntimeException("Failed to initialize schema_meta table", e);
        }
    }
}