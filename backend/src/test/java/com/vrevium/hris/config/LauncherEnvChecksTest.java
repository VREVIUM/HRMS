package com.vrevium.hris.config;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs the real launcher environment checks against temporary env files.
 * It catches gaps that previously allowed incomplete env files: missing root
 * shared settings, missing backend settings, conflicting shared values,
 * subfolder launches and precedence of the process environment.
 */
class LauncherEnvChecksTest {

    private static final String DB_PASSWORD = "test-db-password-0123456789abcdef";
    private static final String RUNTIME_PASSWORD = "test-runtime-password-0123456789";
    private static final String JWT_SECRET = "test-jwt-secret-0123456789abcdefghijklmnop";
    private static final String STORAGE_SUFFIX = "/storage";

    @Test
    void validEnvPassesBashLauncherChecks(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        ProcessResult result = runBash(repo);
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    @Test
    void bashRejectsMissingRootRuntimePassword(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Map<String, String> files = validEnvFiles(temp, STORAGE_SUFFIX);
        files.put(".env", removeLine(files.get(".env"), "APP_DB_RUNTIME_PASSWORD"));
        Path repo = createRepo(temp, files);
        ProcessResult result = runBash(repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output())
                .contains("Root .env is missing required environment variables")
                .contains("APP_DB_RUNTIME_PASSWORD");
    }

    @Test
    void bashRejectsMissingBackendJwtSecret(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Map<String, String> files = validEnvFiles(temp, STORAGE_SUFFIX);
        files.put("backend/.env", removeLine(files.get("backend/.env"), "JWT_SECRET"));
        Path repo = createRepo(temp, files);
        ProcessResult result = runBash(repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output())
                .contains("backend/.env is missing required environment variables")
                .contains("JWT_SECRET");
    }

    @Test
    void bashRejectsSharedConflictWithVariableNameOnly(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Map<String, String> files = validEnvFiles(temp, STORAGE_SUFFIX);
        String conflicting = "conflicting-backend-password-value";
        files.put("backend/.env", files.get("backend/.env") + "\nDB_PASSWORD=" + conflicting);
        Path repo = createRepo(temp, files);
        ProcessResult result = runBash(repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output())
                .contains("DB_PASSWORD")
                .doesNotContain(DB_PASSWORD)
                .doesNotContain(conflicting);
    }

    @Test
    void bashWorksWhenRunFromSubfolder(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        Path subfolder = repo.resolve("scripts");
        ProcessResult result = run(repo,
                List.of("bash", "vrm-hris-start.sh", "--no-menu", "--action", "check-env"),
                subfolder, Map.of());
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    @Test
    void bashEnvFilesBeatStaleProcessEnvironment(@TempDir Path temp) throws Exception {
        assumeBash();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        ProcessResult result = run(repo,
                List.of("bash", "-c",
                        "APP_STORAGE_ROOT=relative-override JWT_SECRET=short "
                                + "DB_PASSWORD=stale-process-password "
                                + "bash scripts/vrm-hris-start.sh --no-menu --action check-env"),
                repo, Map.of());
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    @Test
    void bashRejectsRelativeStorageRoot(@TempDir Path temp) throws Exception {
        assumeBash();
        Map<String, String> files = validEnvFiles(temp, "storage");
        files.put(".env", replaceValue(files.get(".env"), "APP_STORAGE_ROOT", "storage"));
        Path repo = createRepo(temp, files);
        ProcessResult result = runBash(repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output()).contains("APP_STORAGE_ROOT must be an absolute path.");
    }

    @Test
    void validEnvPassesPowerShellLauncherChecks(@TempDir Path temp) throws Exception {
        String shell = assumePowerShell();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        ProcessResult result = runPowerShell(shell, repo);
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    @Test
    void powershellRejectsMissingRootRuntimePassword(@TempDir Path temp) throws Exception {
        String shell = assumePowerShell();
        Files.createDirectories(temp.resolve("storage"));
        Map<String, String> files = validEnvFiles(temp, STORAGE_SUFFIX);
        files.put(".env", removeLine(files.get(".env"), "APP_DB_RUNTIME_PASSWORD"));
        Path repo = createRepo(temp, files);
        ProcessResult result = runPowerShell(shell, repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output())
                .contains("Root .env is missing required environment variables")
                .contains("APP_DB_RUNTIME_PASSWORD");
    }

    @Test
    void powershellRejectsSharedConflictWithVariableNameOnly(@TempDir Path temp) throws Exception {
        String shell = assumePowerShell();
        Files.createDirectories(temp.resolve("storage"));
        Map<String, String> files = validEnvFiles(temp, STORAGE_SUFFIX);
        String conflicting = "conflicting-backend-password-value";
        files.put("backend/.env", files.get("backend/.env") + "\nDB_PASSWORD=" + conflicting);
        Path repo = createRepo(temp, files);
        ProcessResult result = runPowerShell(shell, repo);
        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.output())
                .contains("DB_PASSWORD")
                .doesNotContain(DB_PASSWORD)
                .doesNotContain(conflicting);
    }

    @Test
    void powershellWorksWhenRunFromSubfolder(@TempDir Path temp) throws Exception {
        String shell = assumePowerShell();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        Path subfolder = repo.resolve("scripts");
        ProcessResult result = run(repo,
                List.of(shell, "-NoProfile", "-ExecutionPolicy", "Bypass",
                        "-File", "vrm-hris-start.ps1",
                        "-NoMenu", "-Action", "check-env"),
                subfolder, Map.of());
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    @Test
    void powershellEnvFilesBeatStaleProcessEnvironment(@TempDir Path temp) throws Exception {
        String shell = assumePowerShell();
        Files.createDirectories(temp.resolve("storage"));
        Path repo = createRepo(temp, validEnvFiles(temp, STORAGE_SUFFIX));
        ProcessResult result = run(repo,
                List.of(shell, "-NoProfile", "-ExecutionPolicy", "Bypass",
                        "-File", "scripts/vrm-hris-start.ps1", "-NoMenu", "-Action", "check-env"),
                repo, Map.of("APP_STORAGE_ROOT", "relative-override",
                        "JWT_SECRET", "short",
                        "DB_PASSWORD", "stale-process-password"));
        assertThat(result.exitCode()).as(result.output()).isZero();
        assertThat(result.output()).contains("Environment configuration passed all launcher checks.");
    }

    private static Map<String, String> validEnvFiles(Path temp, String storageSuffix) {
        String storage = temp.toAbsolutePath().normalize().toString().replace('\\', '/') + storageSuffix;
        Map<String, String> files = new LinkedHashMap<>();
        files.put(".env", String.join("\n",
                "DB_USERNAME=vrevium_app",
                "DB_PASSWORD=" + DB_PASSWORD,
                "APP_DB_RUNTIME_USERNAME=vrevium_runtime",
                "APP_DB_RUNTIME_PASSWORD=" + RUNTIME_PASSWORD,
                "APP_STORAGE_ROOT=" + storage));
        files.put("backend/.env", String.join("\n",
                "DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris",
                "JWT_SECRET=" + JWT_SECRET,
                "APP_ENCRYPTION_MASTER_KEY=",
                "SPRING_PROFILES_ACTIVE=dev",
                "RAZORPAY_WEBHOOK_SECRET=test-webhook-secret-0123456789"));
        files.put("database/.env", "# database-only settings\nPGHOST=localhost\n");
        files.put("frontend/.env", "VITE_API_BASE_URL=http://localhost:8080/api/v1");
        return files;
    }

    private static Path createRepo(Path temp, Map<String, String> envFiles) throws IOException {
        Path repo = temp.toAbsolutePath().normalize();
        Files.createDirectories(repo.resolve("scripts"));
        Path sourceScripts = repoRoot().resolve("scripts");
        for (String name : List.of("vrm-hris-start.sh", "vrm-hris-start.ps1")) {
            Files.copy(sourceScripts.resolve(name), repo.resolve("scripts").resolve(name));
        }
        for (Map.Entry<String, String> entry : envFiles.entrySet()) {
            Path file = repo.resolve(entry.getKey());
            Files.createDirectories(file.getParent());
            // CRLF exercises the real Windows line ending path in both launchers.
            String content = entry.getValue().replace("\r\n", "\n").replace("\n", "\r\n");
            Files.writeString(file, content, StandardCharsets.UTF_8);
        }
        return repo;
    }

    private static ProcessResult runBash(Path repo) throws Exception {
        return run(repo,
                List.of("bash", "scripts/vrm-hris-start.sh", "--no-menu", "--action", "check-env"),
                repo, Map.of());
    }

    private static ProcessResult runPowerShell(String shell, Path repo) throws Exception {
        return run(repo,
                List.of(shell, "-NoProfile", "-ExecutionPolicy", "Bypass",
                        "-File", "scripts/vrm-hris-start.ps1", "-NoMenu", "-Action", "check-env"),
                repo, Map.of());
    }

    private static ProcessResult run(Path repo, List<String> command, Path cwd,
                                     Map<String, String> extraEnv) throws Exception {
        ProcessBuilder builder = new ProcessBuilder(command);
        builder.directory(cwd.toFile());
        builder.redirectErrorStream(true);
        Map<String, String> env = builder.environment();
        for (String key : new ArrayList<>(env.keySet())) {
            if (key.startsWith("DB_") || key.startsWith("APP_") || key.startsWith("PG")
                    || key.equals("JWT_SECRET") || key.equals("SPRING_PROFILES_ACTIVE")
                    || key.startsWith("RAZORPAY_") || key.startsWith("BILLING_")) {
                env.remove(key);
            }
        }
        env.putAll(extraEnv);
        Process process = builder.start();
        String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        int exitCode = process.waitFor();
        return new ProcessResult(exitCode, output);
    }

    private static String removeLine(String content, String key) {
        List<String> kept = new ArrayList<>();
        for (String line : content.split("\\R")) {
            if (line.startsWith(key + "=")) {
                continue;
            }
            kept.add(line);
        }
        return String.join("\n", kept);
    }

    private static String replaceValue(String content, String key, String value) {
        List<String> replaced = new ArrayList<>();
        for (String line : content.split("\\R")) {
            replaced.add(line.startsWith(key + "=") ? key + "=" + value : line);
        }
        return String.join("\n", replaced);
    }

    private static void assumeBash() {
        boolean available;
        try {
            Process p = new ProcessBuilder("bash", "-c", "exit 0").start();
            available = p.waitFor() == 0;
        } catch (Exception exception) {
            available = false;
        }
        Assumptions.assumeTrue(available, "bash is not available on this host");
    }

    private static String assumePowerShell() {
        for (String candidate : List.of("pwsh", "powershell", "powershell.exe")) {
            try {
                Process p = new ProcessBuilder(candidate, "-NoProfile", "-Command", "exit 0").start();
                if (p.waitFor() == 0) {
                    return candidate;
                }
            } catch (Exception ignored) {
                // try next shell name
            }
        }
        Assumptions.assumeTrue(false, "PowerShell is not available on this host");
        return "powershell.exe";
    }

    private static Path repoRoot() {
        Path current = Path.of("").toAbsolutePath().normalize();
        while (current != null) {
            if (Files.isDirectory(current.resolve(".git"))
                    && Files.isRegularFile(current.resolve("scripts/vrm-hris-start.sh"))) {
                return current;
            }
            current = current.getParent();
        }
        throw new IllegalStateException("Cannot locate repository root from " + Path.of("").toAbsolutePath());
    }

    private record ProcessResult(int exitCode, String output) {
    }
}
