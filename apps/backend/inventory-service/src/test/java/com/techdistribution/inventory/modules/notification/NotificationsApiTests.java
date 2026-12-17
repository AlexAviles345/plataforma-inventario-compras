package com.techdistribution.inventory.modules.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.techdistribution.inventory.modules.projection.UserProjectionIngestor;
import com.techdistribution.inventory.modules.projection.event.UserEvent;
import com.techdistribution.inventory.modules.projection.event.UserEventValidator;
import com.techdistribution.inventory.support.IntegrationTest;
import com.techdistribution.inventory.support.Tokens;
import com.techdistribution.inventory.support.UserEvents;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Predicate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

class NotificationsApiTests extends IntegrationTest {

    private static final String NOTIFICATIONS = "/api/inventory/me/notifications";
    private static final String PRODUCTS = "/api/inventory/products";
    private static final AtomicLong OFFSETS = new AtomicLong();
    private static final UUID COLLEAGUE = UUID.fromString("2b0c7c55-9c55-4c1e-8a3a-0d8d1f4b6a01");

    @Autowired
    private NotificationStreams streams;

    @Autowired
    private UserEventValidator validator;

    @Autowired
    private UserProjectionIngestor ingestor;

    @AfterEach
    void closeStreams() {
        streams.closeAll();
    }

    @Test
    void listsNothingWhenThereAreNoNotifications() throws Exception {
        perform(get(NOTIFICATIONS))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.items.length()").value(0))
                .andExpect(jsonPath("$.data.nextCursor").doesNotExist())
                .andExpect(jsonPath("$.data.unreadCount").value(0));
    }

    @Test
    void pagesByCursorFromNewestToOldest() throws Exception {
        seed(Tokens.MANAGER_ID, 25);
        JsonNode first = data(perform(get(NOTIFICATIONS).param("limit", "10")).andExpect(status().isOk()));
        assertThat(titles(first)).containsExactly(
                "Aviso 1", "Aviso 2", "Aviso 3", "Aviso 4", "Aviso 5",
                "Aviso 6", "Aviso 7", "Aviso 8", "Aviso 9", "Aviso 10");
        assertThat(first.get("unreadCount").asLong()).isEqualTo(25);
        assertThat(first.get("nextCursor").stringValue()).isEqualTo(first.get("items").get(9).get("id").stringValue());

        JsonNode second = data(perform(get(NOTIFICATIONS).param("limit", "10")
                .param("cursor", first.get("nextCursor").stringValue())).andExpect(status().isOk()));
        assertThat(titles(second).getFirst()).isEqualTo("Aviso 11");
        JsonNode third = data(perform(get(NOTIFICATIONS).param("limit", "10")
                .param("cursor", second.get("nextCursor").stringValue())).andExpect(status().isOk()));
        assertThat(titles(third)).containsExactly("Aviso 21", "Aviso 22", "Aviso 23", "Aviso 24", "Aviso 25");
        assertThat(third.get("nextCursor").isNull()).isTrue();

        assertThat(data(perform(get(NOTIFICATIONS))).get("items").size()).isEqualTo(20);
    }

    @Test
    void marksOneOrAllAsRead() throws Exception {
        seed(Tokens.MANAGER_ID, 3);
        String newest = data(perform(get(NOTIFICATIONS))).get("items").get(0).get("id").stringValue();

        perform(post(NOTIFICATIONS + "/" + newest + "/read"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").value(2));
        perform(post(NOTIFICATIONS + "/" + newest + "/read")).andExpect(status().isOk());
        perform(get(NOTIFICATIONS)).andExpect(jsonPath("$.data.items[0].readAt").isString());

        perform(post(NOTIFICATIONS + "/read-all"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").value(0));
        perform(get(NOTIFICATIONS)).andExpect(jsonPath("$.data.unreadCount").value(0));
    }

    @Test
    void doesNotExposeNotificationsOfOtherUsers() throws Exception {
        seed(COLLEAGUE, 1);
        String foreign = jdbc.sql("SELECT BIN_TO_UUID(id) FROM notifications").query(String.class).single();

        perform(post(NOTIFICATIONS + "/" + foreign + "/read"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
        perform(get(NOTIFICATIONS).param("cursor", foreign))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.details[0].code").value("INVALID_CURSOR"));
        assertThat(jdbc.sql("SELECT COUNT(*) FROM notifications WHERE read_at IS NULL").query(Long.class).single())
                .isEqualTo(1);
    }

    @Test
    void validatesCursorLimitAndUnknownParameters() throws Exception {
        perform(get(NOTIFICATIONS).param("cursor", "no-es-uuid").param("limit", "0").param("page", "2"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.details[?(@.field == 'cursor')].code").value("INVALID_UUID"))
                .andExpect(jsonPath("$.details[?(@.field == 'limit')].code").value("OUT_OF_RANGE"))
                .andExpect(jsonPath("$.details[?(@.field == 'page')].code").value("UNKNOWN_FIELD"));
        perform(get(NOTIFICATIONS).param("limit", "51")).andExpect(status().isBadRequest());
        perform(post(NOTIFICATIONS + "/no-es-uuid/read")).andExpect(status().isBadRequest());
    }

    @Test
    void warnsOtherInventoryUsersWhenStockCrossesTheThresholds() throws Exception {
        UUID inactive = UUID.randomUUID();
        UUID purchases = UUID.randomUUID();
        UUID admin = UUID.randomUUID();
        projectUser(COLLEAGUE, true, "[{\"system\":\"INVENTORY\",\"role\":\"INVENTORY_MANAGER\"}]");
        projectUser(admin, true, "[{\"system\":\"INVENTORY\",\"role\":\"ADMIN\"}]");
        projectUser(inactive, false, "[{\"system\":\"INVENTORY\",\"role\":\"INVENTORY_MANAGER\"}]");
        projectUser(purchases, true, "[{\"system\":\"PURCHASES\",\"role\":\"PURCHASES_AGENT\"}]");
        UUID product = createProduct("LAP-001", "Laptop", 20);

        updateStock(product, 1, 12, true);
        assertThat(notices(COLLEAGUE)).isEmpty();

        updateStock(product, 2, 5, true);
        assertThat(notices(COLLEAGUE)).containsExactly("LOW_STOCK|Existencias bajas|Laptop (LAP-001) bajó a 5 unidades.|/productos/" + product);
        assertThat(notices(admin)).hasSize(1);
        assertThat(notices(Tokens.MANAGER_ID)).isEmpty();
        assertThat(notices(inactive)).isEmpty();
        assertThat(notices(purchases)).isEmpty();

        // Seguir bajando dentro del rango no repite el aviso.
        updateStock(product, 3, 3, true);
        assertThat(notices(COLLEAGUE)).hasSize(1);

        updateStock(product, 4, 0, true);
        assertThat(notices(COLLEAGUE)).hasSize(2)
                .contains("OUT_OF_STOCK|Producto agotado|Laptop (LAP-001) se quedó sin existencias.|/productos/" + product);

        // Un producto inactivo no genera avisos.
        updateStock(product, 5, 30, true);
        updateStock(product, 6, 0, false);
        assertThat(notices(COLLEAGUE)).hasSize(2);
    }

    @Test
    void warnsTheUserWhenTheirInventoryAccessChanges() {
        UUID user = UUID.randomUUID();
        ingest(UserEvents.event(user, 1, true, UserEvents.INVENTORY_MANAGER));
        assertThat(notices(user)).isEmpty();

        ingest(UserEvents.event(user, 2, true, List.of(Map.of("system", "INVENTORY", "role", "ADMIN"))));
        assertThat(notices(user)).containsExactly("ACCESS_CHANGED|Tus accesos cambiaron|Ahora tienes el rol "
                + "Administrador en Inventario. Si tu sesión se cerró, vuelve a iniciarla.|");

        // Mismo rol: no hay aviso; sin acceso a Inventario tampoco.
        ingest(UserEvents.event(user, 3, true, List.of(Map.of("system", "INVENTORY", "role", "ADMIN"))));
        ingest(UserEvents.event(user, 4, true, UserEvents.PURCHASES_AGENT));
        assertThat(notices(user)).hasSize(1);

        // Recuperar el acceso sí avisa.
        ingest(UserEvents.event(user, 5, true, UserEvents.INVENTORY_MANAGER));
        assertThat(notices(user)).hasSize(2);
    }

    @Test
    void streamsTheSummaryAndPushesNewNotifications() throws Exception {
        MvcResult result = mockMvc.perform(get(NOTIFICATIONS + "/stream")
                        .header("Authorization", Tokens.bearer(Tokens.manager()))
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("X-Accel-Buffering", "no"))
                .andReturn();

        String first = awaitContent(result, content -> events(content) == 1);
        assertThat(first).startsWith("retry:5000\n");
        assertThat(first).contains("data:{\"unreadCount\":0,\"latest\":null}");

        seed(Tokens.MANAGER_ID, 1);
        String second = awaitContent(result, content -> events(content) == 2);
        assertThat(second).contains("\"unreadCount\":1").contains("\"title\":\"Aviso 1\"");
        assertThat(result.getResponse().getContentType()).startsWith(MediaType.TEXT_EVENT_STREAM_VALUE);
    }

    @Test
    void requiresAnInventoryToken() throws Exception {
        mockMvc.perform(get(NOTIFICATIONS)).andExpect(status().isUnauthorized());
        mockMvc.perform(get(NOTIFICATIONS + "/stream")).andExpect(status().isUnauthorized());
        mockMvc.perform(get(NOTIFICATIONS)
                        .header("Authorization", Tokens.bearer(Tokens.sign(Tokens.claims("PURCHASES_AGENT", "PURCHASES")))))
                .andExpect(status().isForbidden());
    }

    // --- Utilidades -------------------------------------------------------

    /** Aviso 1 es el más reciente; cada uno es un minuto más antiguo. */
    private void seed(UUID userId, int count) {
        jdbc.sql("""
                INSERT INTO notifications (id, user_id, type, title, body, link, created_at)
                WITH RECURSIVE seq (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < :count)
                SELECT UUID_TO_BIN(UUID()), UUID_TO_BIN(:userId), 'TEST', CONCAT('Aviso ', n), CONCAT('Detalle ', n),
                       NULL, UTC_TIMESTAMP(6) - INTERVAL n MINUTE
                FROM seq
                """)
                .param("count", count)
                .param("userId", userId.toString())
                .update();
    }

    private List<String> notices(UUID userId) {
        return jdbc.sql("""
                SELECT CONCAT_WS('|', type, title, body, COALESCE(link, '')) FROM notifications
                WHERE user_id = UUID_TO_BIN(:id) ORDER BY created_at, title
                """)
                .param("id", userId.toString())
                .query(String.class)
                .list();
    }

    private UUID createProduct(String sku, String name, long stock) throws Exception {
        String body = "{\"sku\":\"" + sku + "\",\"name\":\"" + name + "\",\"stockOnHand\":" + stock + "}";
        return UUID.fromString(data(perform(post(PRODUCTS), body).andExpect(status().isCreated()))
                .get("id").stringValue());
    }

    private void updateStock(UUID product, long version, long stock, boolean active) throws Exception {
        String body = "{\"expectedVersion\":" + version + ",\"sku\":\"LAP-001\",\"name\":\"Laptop\",\"stockOnHand\":"
                + stock + ",\"active\":" + active + ",\"reason\":\"Conteo físico\"}";
        perform(put(PRODUCTS + "/" + product), body).andExpect(status().isOk());
    }

    private void ingest(Map<String, Object> event) {
        String raw = jsonMapper.writeValueAsString(event);
        UserEvent parsed = validator.validate(raw, event.get("aggregateId").toString());
        ingestor.ingest(parsed, raw,
                new UserProjectionIngestor.Position("inventory.auth-users.v1", "auth.users.events", 0,
                        OFFSETS.incrementAndGet()));
    }

    /** Eventos completos: cada uno termina con una línea en blanco. */
    private static int events(String content) {
        if (!content.endsWith("\n\n")) return -1;
        return content.split("event:notifications", -1).length - 1;
    }

    private static String awaitContent(MvcResult result, Predicate<String> ready) throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        while (System.nanoTime() < deadline) {
            String content = result.getResponse().getContentAsString();
            if (ready.test(content)) return content;
            Thread.sleep(100);
        }
        throw new AssertionError("El flujo no envió lo esperado: " + result.getResponse().getContentAsString());
    }

    private List<String> titles(JsonNode page) {
        return page.get("items").valueStream().map(item -> item.get("title").stringValue()).toList();
    }

    private JsonNode data(ResultActions actions) throws Exception {
        return jsonMapper.readTree(actions.andReturn().getResponse().getContentAsString()).get("data");
    }

    private ResultActions perform(MockHttpServletRequestBuilder request) throws Exception {
        return perform(request, null);
    }

    private ResultActions perform(MockHttpServletRequestBuilder request, String json) throws Exception {
        request.header("Authorization", Tokens.bearer(Tokens.manager()));
        if (json != null) request.contentType(MediaType.APPLICATION_JSON).content(json);
        return mockMvc.perform(request);
    }
}
