package com.techdistribution.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.techdistribution.inventory.modules.projection.dlq.DlqIncidents;
import com.techdistribution.inventory.support.IntegrationTest;
import com.techdistribution.inventory.support.Tokens;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class InventoryServiceApplicationTests extends IntegrationTest {

    @Autowired
    private DlqIncidents incidents;

    @Test
    void contextLoads() {
    }

    @Test
    void exposesHealthEndpoints() throws Exception {
        mockMvc.perform(get("/health/live"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.service").value("inventory-service"));

        mockMvc.perform(get("/health/ready"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ready"))
                .andExpect(jsonPath("$.unresolvedDlqIncidents").doesNotExist());
    }

    @Test
    void readinessReportsUnresolvedDlqIncidentsUntilResolved() throws Exception {
        for (long offset : new long[] {7, 8}) {
            incidents.record(new DlqIncidents.Failure("inventory.auth-users.v1", "auth.users.events", 0, offset,
                    "inventory.auth-users.dlq", "PermanentEventException", "JSON invalido", 1, Instant.now()));
        }
        mockMvc.perform(get("/health/ready"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("degraded"))
                .andExpect(jsonPath("$.unresolvedDlqIncidents").value(2));

        long first = incidents.listUnresolved().getFirst().id();
        assertThat(incidents.resolve(first, "Reprocesado a mano", Instant.now())).isEqualTo(1);
        assertThat(incidents.resolve(first, null, Instant.now())).isZero();
        mockMvc.perform(get("/health/ready")).andExpect(jsonPath("$.unresolvedDlqIncidents").value(1));

        // La misma posición que vuelve a la DLQ reabre su incidente en lugar de duplicarlo.
        incidents.record(new DlqIncidents.Failure("inventory.auth-users.v1", "auth.users.events", 0, 7,
                "inventory.auth-users.dlq", "IllegalStateException", "otra vez", 5, Instant.now()));
        assertThat(incidents.listUnresolved()).hasSize(2);

        assertThat(incidents.resolve(null, null, Instant.now())).isEqualTo(2);
        mockMvc.perform(get("/health/ready"))
                .andExpect(jsonPath("$.status").value("ready"))
                .andExpect(jsonPath("$.unresolvedDlqIncidents").doesNotExist());
    }

    @Test
    void exposesOpenApiAndSwaggerInDevelopment() throws Exception {
        mockMvc.perform(get("/api/inventory/openapi.json"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("TechDistribution Inventory Service"))
                .andExpect(jsonPath("$.paths['/api/inventory/products'].get").exists())
                .andExpect(jsonPath("$.paths['/api/inventory/products'].post").exists())
                .andExpect(jsonPath("$.paths['/api/inventory/products/stats'].get").exists())
                .andExpect(jsonPath("$.paths['/api/inventory/products/{id}'].put").exists())
                .andExpect(jsonPath("$.paths['/api/inventory/products'].get.parameters[?(@.name == 'actor')]")
                        .isEmpty());

        // Swagger UI pide su configuración bajo el schema; tampoco exige token.
        mockMvc.perform(get("/api/inventory/openapi.json/swagger-config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.url").value("/api/inventory/openapi.json"));

        mockMvc.perform(get("/docs"))
                .andExpect(status().is3xxRedirection())
                .andExpect(redirectedUrl("/swagger-ui/index.html"));
    }

    @Test
    void unknownRoutesReturnTheErrorContract() throws Exception {
        mockMvc.perform(get("/"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/inventory").header("Authorization", Tokens.bearer(Tokens.manager())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"))
                .andExpect(jsonPath("$.source").value("inventory"));
    }
}
