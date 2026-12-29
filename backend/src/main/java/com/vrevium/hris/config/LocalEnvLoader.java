package com.vrevium.hris.config;

import java.io.IOException;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;

/**
 * Loads the untracked backend/.env file into system properties for direct runs
 * (IDE, mvn spring-boot:run, java -jar). Process environment variables and
 * existing system properties always take precedence. The root .env is never
 * read. Automated tests do not call the application main method, so they never
 * read a developer's .env.
 */
public final class LocalEnvLoader {

    private LocalEnvLoader() {
    }

    public static void load() {
        for (Map.Entry<String, String> entry : read(Path.of(".")).entrySet()) {
            if (System.getProperty(entry.getKey()) == null
                    && System.getenv(entry.getKey()) == null) {
                System.setProperty(entry.getKey(), entry.getValue());
            }
        }
    }

    static Map<String, String> read(Path workingDir) {
        Properties properties = new Properties();
        loadFile(resolveBackendEnv(workingDir), properties);
        Map<String, String> values = new LinkedHashMap<>();
        for (String name : properties.stringPropertyNames()) {
            String value = properties.getProperty(name);
            // Blank entries mean "use the application default", matching the
            // launchers. Setting an empty system property would otherwise
            // override Spring placeholders such as ${APP_ENCRYPTION_MASTER_KEY:default}.
            if (value != null && !value.isBlank()) {
                values.put(name, value);
            }
        }
        return values;
    }

    private static Path resolveBackendEnv(Path workingDir) {
        Path dir = workingDir.toAbsolutePath().normalize();
        Path fromRepoRoot = dir.resolve("backend").resolve(".env");
        if (Files.isRegularFile(fromRepoRoot)) {
            return fromRepoRoot;
        }
        // Launchers and IDEs can start the backend with backend/ as the
        // working directory; that directory's .env is backend/.env.
        if (dir.getFileName() != null
                && "backend".equals(dir.getFileName().toString())
                && Files.isRegularFile(dir.resolve("pom.xml"))) {
            return dir.resolve(".env");
        }
        return fromRepoRoot;
    }

    private static void loadFile(Path path, Properties target) {
        if (!Files.isRegularFile(path)) {
            return;
        }
        try (Reader reader = Files.newBufferedReader(path, StandardCharsets.UTF_8)) {
            target.load(reader);
        } catch (IOException ex) {
            throw new UncheckedIOException("Unable to read local env file " + path, ex);
        }
    }
}
