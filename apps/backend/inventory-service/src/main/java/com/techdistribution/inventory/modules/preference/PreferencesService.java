package com.techdistribution.inventory.modules.preference;

import com.techdistribution.inventory.common.api.UtcTimestamps;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Lectura y guardado de las preferencias por usuario; una fila por usuario. */
@Service
public class PreferencesService {

    public static final String DEFAULT_THEME = "system";

    private final JdbcClient jdbc;

    public PreferencesService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public PreferencesView get(UUID userId) {
        return jdbc.sql("SELECT theme, updated_at FROM user_preferences WHERE user_id = UUID_TO_BIN(:id)")
                .param("id", userId.toString())
                .query((rs, row) -> new PreferencesView(
                        rs.getString("theme"), UtcTimestamps.format(rs.getTimestamp("updated_at").toInstant())))
                .optional()
                .orElse(new PreferencesView(DEFAULT_THEME, null));
    }

    @Transactional
    public PreferencesView update(UUID userId, String theme) {
        Instant now = UtcTimestamps.now();
        jdbc.sql("""
                INSERT INTO user_preferences (user_id, theme, updated_at)
                VALUES (UUID_TO_BIN(:id), :theme, :updatedAt) AS incoming
                ON DUPLICATE KEY UPDATE theme = incoming.theme, updated_at = incoming.updated_at
                """)
                .param("id", userId.toString())
                .param("theme", theme)
                .param("updatedAt", Timestamp.from(now))
                .update();
        return new PreferencesView(theme, UtcTimestamps.format(now));
    }
}
