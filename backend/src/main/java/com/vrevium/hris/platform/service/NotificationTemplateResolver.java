package com.vrevium.hris.platform.service;

import com.vrevium.hris.platform.entity.SysNotificationTemplate;
import com.vrevium.hris.platform.repository.SysNotificationTemplateRepository;
import org.springframework.stereotype.Service;

import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Resolves platform notification templates by code, channel and locale.
 *
 * <p>The requested locale is tried first, then {@code en}. The caller keeps its
 * previous hardcoded copy as the final fallback, so a missing or deactivated
 * template never blocks an email. Tokens use the simple {@code {{name}}} form;
 * no template-engine dependency is added.</p>
 */
@Service
public class NotificationTemplateResolver {

    private static final String DEFAULT_LOCALE = "en";

    public record Rendered(String subject, String body) {
    }

    private final SysNotificationTemplateRepository templateRepository;

    public NotificationTemplateResolver(SysNotificationTemplateRepository templateRepository) {
        this.templateRepository = templateRepository;
    }

    public Optional<Rendered> resolve(
            String templateCode,
            String channel,
            String locale,
            Map<String, String> placeholders) {
        String requestedLocale = locale == null || locale.isBlank()
                ? DEFAULT_LOCALE
                : locale.trim().toLowerCase(Locale.ROOT);
        String normalizedChannel = channel == null ? "EMAIL" : channel.trim().toUpperCase(Locale.ROOT);
        String normalizedCode = templateCode == null ? "" : templateCode.trim().toUpperCase(Locale.ROOT);

        Optional<SysNotificationTemplate> template = templateRepository
                .findFirstByTemplateCodeAndChannelAndLocaleAndIsDeletedFalseAndIsActiveTrue(
                        normalizedCode, normalizedChannel, requestedLocale);
        if (template.isEmpty() && !DEFAULT_LOCALE.equals(requestedLocale)) {
            template = templateRepository
                    .findFirstByTemplateCodeAndChannelAndLocaleAndIsDeletedFalseAndIsActiveTrue(
                            normalizedCode, normalizedChannel, DEFAULT_LOCALE);
        }
        return template.map(value -> new Rendered(
                render(value.getSubjectTemplate(), placeholders),
                render(value.getBodyTemplate(), placeholders)));
    }

    private String render(String template, Map<String, String> placeholders) {
        if (template == null) {
            return null;
        }
        String rendered = template;
        if (placeholders != null) {
            for (Map.Entry<String, String> entry : placeholders.entrySet()) {
                if (entry.getKey() != null) {
                    rendered = rendered.replace(
                            "{{" + entry.getKey() + "}}",
                            entry.getValue() == null ? "" : entry.getValue());
                }
            }
        }
        return rendered;
    }
}
