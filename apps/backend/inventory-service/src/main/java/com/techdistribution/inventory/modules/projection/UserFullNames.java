package com.techdistribution.inventory.modules.projection;

import java.nio.ByteBuffer;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Nombres completos (nombre(s) y apellidos) de usuarios según la proyección local
 * de Auth. Se resuelven en una sola consulta por lote; un usuario aún no proyectado
 * simplemente no aparece en el resultado (la API muestra entonces el nombre como null).
 */
@Component
public class UserFullNames {

    private final JdbcClient jdbc;

    public UserFullNames(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Map<UUID, String> resolve(Collection<UUID> userIds) {
        List<byte[]> ids = new LinkedHashSet<>(userIds).stream()
                .filter(Objects::nonNull)
                .map(UserFullNames::toBytes)
                .toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> names = new HashMap<>();
        jdbc.sql("""
                SELECT user_id, CONCAT_WS(' ', given_names, first_surname, second_surname) AS full_name
                FROM user_projections WHERE user_id IN (:ids)
                """)
                .param("ids", ids)
                .query((rs, row) -> names.put(fromBytes(rs.getBytes("user_id")), rs.getString("full_name")))
                .list();
        return names;
    }

    private static byte[] toBytes(UUID id) {
        return ByteBuffer.allocate(16)
                .putLong(id.getMostSignificantBits())
                .putLong(id.getLeastSignificantBits())
                .array();
    }

    private static UUID fromBytes(byte[] bytes) {
        ByteBuffer buffer = ByteBuffer.wrap(bytes);
        return new UUID(buffer.getLong(), buffer.getLong());
    }
}
