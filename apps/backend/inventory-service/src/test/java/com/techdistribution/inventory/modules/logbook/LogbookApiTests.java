package com.techdistribution.inventory.modules.logbook;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.techdistribution.inventory.support.IntegrationTest;
import com.techdistribution.inventory.support.Tokens;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;

class LogbookApiTests extends IntegrationTest {

    private static final String PRODUCTS = "/api/inventory/products";
    private static final String LOGBOOK = "/api/inventory/logbook";
    private static final UUID ADMIN_ID = UUID.fromString("0b9f4c1e-4d7a-4f7e-9a51-3c1d2e5f6a70");
    private static final String CLIENT_IP = "203.0.113.7";
    private static final String USER_AGENT = "Pruebas/1.0";

    @Test
    void httpChangesAreLoggedWithTheRequestContext() throws Exception {
        String requestId = UUID.randomUUID().toString();
        UUID id = create("LAP-001", "Laptop", 10, requestId);

        List<Map<String, Object>> created = rows("PRODUCT_CREATED");
        assertThat(created).extracting(row -> row.get("affected_table") + " " + row.get("operation"))
                .containsExactly("products INSERT", "stock_adjustments INSERT");
        Map<String, Object> product = created.getFirst();
        assertThat(product.get("record_id")).isEqualTo(id.toString());
        assertThat((String) created.get(1).get("record_id")).startsWith(id + ":");
        assertThat(product.get("source")).isEqualTo("SYSTEM");
        assertThat(product.get("module")).isEqualTo("Catálogo de productos");
        assertThat(product.get("entity")).isEqualTo("Producto");
        assertThat(product.get("description")).isEqualTo("Alta del producto LAP-001 (Laptop) con 10 en existencia");
        assertThat(product.get("request_id")).isEqualTo(requestId);
        assertThat(product.get("user_application")).isEqualTo(Tokens.MANAGER_ID.toString());
        assertThat(product.get("user_role")).isEqualTo("INVENTORY:INVENTORY_MANAGER");
        assertThat(product.get("ip")).isEqualTo(CLIENT_IP);
        assertThat(product.get("user_agent")).isEqualTo(USER_AGENT);
        assertThat((String) product.get("db_user")).startsWith("inventory_user@");
        assertThat(product.get("previous_data")).isNull();
        JsonNode newData = json(product.get("new_data"));
        assertThat(newData.get("sku").stringValue()).isEqualTo("LAP-001");
        assertThat(newData.get("active").isBoolean()).isTrue();
        // Las filas de una misma transacción comparten el id que genera la base.
        assertThat(product.get("transaction_id")).isNotNull().isEqualTo(created.get(1).get("transaction_id"));

        perform(put(PRODUCTS + "/" + id), update(1, "LAP-001", "Laptop", 25, true, "\"Conteo físico\""))
                .andExpect(status().isOk());
        List<Map<String, Object>> adjusted = rows("STOCK_ADJUSTED");
        // Hibernate ejecuta los INSERT antes que los UPDATE al hacer flush.
        assertThat(adjusted).extracting(row -> row.get("affected_table") + " " + row.get("operation"))
                .containsExactlyInAnyOrder("products UPDATE", "stock_adjustments INSERT");
        Map<String, Object> change = adjusted.stream()
                .filter(row -> "products".equals(row.get("affected_table"))).findFirst().orElseThrow();
        assertThat(change.get("description"))
                .isEqualTo("Ajuste de existencias del producto LAP-001: 10 → 25. Motivo: Conteo físico");
        // En UPDATE solo se guardan las columnas que cambiaron.
        JsonNode before = json(change.get("previous_data"));
        assertThat(before.propertyNames()).containsExactlyInAnyOrder("stock_on_hand", "version", "updated_at");
        assertThat(before.get("stock_on_hand").asLong()).isEqualTo(10);
        assertThat(json(change.get("new_data")).get("stock_on_hand").asLong()).isEqualTo(25);
        assertThat(change.get("transaction_id")).isNotEqualTo(product.get("transaction_id"));

        perform(put(PRODUCTS + "/" + id), update(2, "LAP-001", "Laptop", 25, false, null))
                .andExpect(status().isOk());
        assertThat(rows("PRODUCT_DEACTIVATED")).singleElement()
                .satisfies(row -> assertThat(row.get("description")).isEqualTo("Desactivación del producto LAP-001"));
    }

    @Test
    void rejectedOperationsAreLoggedAsFailures() throws Exception {
        UUID id = create("LAP-001", "Laptop", 10, UUID.randomUUID().toString());

        perform(put(PRODUCTS + "/" + id), update(7, "LAP-001", "Laptop", 10, true, null))
                .andExpect(status().isConflict());
        perform(post(PRODUCTS), "{\"sku\":\"LAP-001\",\"name\":\"Otra\",\"stockOnHand\":1}")
                .andExpect(status().isConflict());
        perform(put(PRODUCTS + "/" + id), update(1, "LAP-001", "   ", 10, true, null))
                .andExpect(status().isBadRequest());

        Map<String, Object> update = rows("PRODUCT_UPDATE_FAILED").getFirst();
        assertThat(update.get("is_successful")).isEqualTo(false);
        assertThat(update.get("record_id")).isEqualTo(id.toString());
        assertThat(update.get("source")).isEqualTo("SYSTEM");
        assertThat(update.get("error_message")).isNotNull();
        assertThat(update.get("affected_table")).isNull();
        assertThat(json(update.get("new_data")).get("code").stringValue()).isEqualTo("VERSION_CONFLICT");
        assertThat(json(rows("PRODUCT_CREATE_FAILED").getFirst().get("new_data")).get("code").stringValue())
                .isEqualTo("SKU_ALREADY_EXISTS");
        // Las validaciones (400) no se registran.
        assertThat(rows("PRODUCT_UPDATE_FAILED")).hasSize(1);
        assertThat(count("WHERE operation = 'UPDATE'")).isZero();
    }

    @Test
    void changesWithoutContextAreLoggedAsDatabase() throws Exception {
        UUID id = create("LAP-001", "Laptop", 10, UUID.randomUUID().toString());

        // Mismo pool que la aplicación: el contexto de la petición anterior ya no existe.
        jdbc.sql("UPDATE products SET name = 'Laptop' WHERE id = UUID_TO_BIN(:id)").param("id", id.toString()).update();
        jdbc.sql("UPDATE products SET name = 'Laptop B' WHERE id = UUID_TO_BIN(:id)").param("id", id.toString()).update();

        Map<String, Object> row = jdbc.sql("SELECT * FROM logbook WHERE operation = 'UPDATE'").query().singleRow();
        assertThat(row.get("source")).isEqualTo("DATABASE");
        assertThat(row.get("action")).isEqualTo("UPDATE");
        assertThat(row.get("user_application")).isNull();
        assertThat(row.get("description")).isNull();
        assertThat(row.get("request_id")).isNull();
        assertThat(json(row.get("previous_data")).get("name").stringValue()).isEqualTo("Laptop");
        assertThat(json(row.get("new_data")).propertyNames()).containsExactly("name");
    }

    @Test
    void theLogbookOnlyAcceptsInserts() throws Exception {
        create("LAP-001", "Laptop", 10, UUID.randomUUID().toString());

        assertThatThrownBy(() -> jdbc.sql("UPDATE logbook SET action = 'X'").update())
                .hasMessageContaining("logbook solo admite inserciones");
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM logbook").update())
                .hasMessageContaining("logbook solo admite inserciones");
        jdbc.sql("""
                INSERT INTO logbook (source, module, action, db_user) VALUES ('SYSTEM', 'Pruebas', 'MANUAL', 'impostor')
                """).update();
        assertThat(jdbc.sql("SELECT db_user FROM logbook WHERE action = 'MANUAL'").query(String.class).single())
                .startsWith("inventory_user@");
        assertThatThrownBy(() -> jdbc.sql("""
                INSERT INTO logbook (source, module, action, db_user, is_successful)
                VALUES ('SYSTEM', 'Pruebas', 'MANUAL', 'x', FALSE)
                """).update()).hasMessageContaining("ck_logbook_error");
    }

    @Test
    void adminListsTheNewestFirstWithTheUser() throws Exception {
        UUID id = create("LAP-001", "Laptop", 10, UUID.randomUUID().toString());
        perform(put(PRODUCTS + "/" + id), update(7, "LAP-001", "Laptop", 10, true, null));

        list("limit", "1")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.meta.total").value(3))
                .andExpect(jsonPath("$.data[0].action").value("PRODUCT_UPDATE_FAILED"))
                .andExpect(jsonPath("$.data[0].isSuccessful").value(false))
                .andExpect(jsonPath("$.data[0].user.id").value(Tokens.MANAGER_ID.toString()))
                .andExpect(jsonPath("$.data[0].user.fullName").value("Gestor Pérez"))
                .andExpect(jsonPath("$.data[0].newData.code").value("VERSION_CONFLICT"));

        list("recordId", id.toString()).andExpect(jsonPath("$.meta.total").value(3));
        list("table", "stock_adjustments").andExpect(jsonPath("$.meta.total").value(1));
        list("success", "false").andExpect(jsonPath("$.meta.total").value(1));
        list("source", "DATABASE").andExpect(jsonPath("$.meta.total").value(0));
        list("search", "LAP-001").andExpect(jsonPath("$.meta.total").value(3));
        list("search", "o%L").andExpect(jsonPath("$.meta.total").value(0));
        list("userId", Tokens.MANAGER_ID.toString()).andExpect(jsonPath("$.meta.total").value(3));
        list("from", "2999-01-01T00:00:00Z").andExpect(jsonPath("$.meta.total").value(0));

        // Una operación: la entrada y las demás filas de su misma transacción.
        Long adjustment = jdbc.sql("SELECT id FROM logbook WHERE affected_table = 'stock_adjustments'")
                .query(Long.class).single();
        list("operationOf", adjustment.toString())
                .andExpect(jsonPath("$.meta.total").value(2))
                .andExpect(jsonPath("$.data[*].affectedTable").value(
                        containsInAnyOrder("products", "stock_adjustments")));
        // Un rechazo no tiene transacción: es una operación por sí solo.
        Long rejection = jdbc.sql("SELECT id FROM logbook WHERE is_successful = FALSE").query(Long.class).single();
        list("operationOf", rejection.toString()).andExpect(jsonPath("$.meta.total").value(1));
    }

    @Test
    void invalidFiltersAreRejected() throws Exception {
        for (String[] filter : new String[][] {
                {"source", "OTHER"}, {"userId", "no-es-uuid"}, {"success", "si"}, {"from", "2026-12-01"},
                {"desconocido", "1"}, {"operationOf", "abc"}}) {
            list(filter[0], filter[1])
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
    }

    @Test
    void onlyAdminsCanReadIt() throws Exception {
        mockMvc.perform(get(LOGBOOK).header("Authorization", Tokens.bearer(Tokens.manager())))
                .andExpect(status().isForbidden());
    }

    // --- Utilidades -------------------------------------------------------

    private ResultActions list(String name, String value) throws Exception {
        projectUser(ADMIN_ID, true, "[{\"system\":\"INVENTORY\",\"role\":\"ADMIN\"}]");
        Map<String, Object> claims = Tokens.claims("ADMIN", "INVENTORY");
        claims.put("sub", ADMIN_ID.toString());
        return mockMvc.perform(get(LOGBOOK).param(name, value).header("Authorization", Tokens.bearer(Tokens.sign(claims))));
    }

    private UUID create(String sku, String name, long stock, String requestId) throws Exception {
        String body = "{\"sku\":\"" + sku + "\",\"name\":\"" + name + "\",\"stockOnHand\":" + stock + "}";
        String response = perform(post(PRODUCTS).header("X-Request-Id", requestId), body)
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return UUID.fromString(jsonMapper.readTree(response).get("data").get("id").stringValue());
    }

    private static String update(long version, String sku, String name, long stock, boolean active, String reason) {
        return "{\"expectedVersion\":" + version + ",\"sku\":\"" + sku + "\",\"name\":\"" + name
                + "\",\"stockOnHand\":" + stock + ",\"active\":" + active
                + (reason == null ? "" : ",\"reason\":" + reason) + "}";
    }

    private ResultActions perform(MockHttpServletRequestBuilder request, String json) throws Exception {
        return mockMvc.perform(request
                .header("Authorization", Tokens.bearer(Tokens.manager()))
                .header(Logbook.CLIENT_IP_HEADER, CLIENT_IP)
                .header("User-Agent", USER_AGENT)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    private List<Map<String, Object>> rows(String action) {
        return jdbc.sql("SELECT * FROM logbook WHERE action = :action ORDER BY id").param("action", action)
                .query().listOfRows();
    }

    private long count(String where) {
        return jdbc.sql("SELECT COUNT(*) FROM logbook " + where).query(Long.class).single();
    }

    private JsonNode json(Object value) {
        return jsonMapper.readTree((String) value);
    }
}
