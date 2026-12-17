package com.techdistribution.inventory.health;

import static org.assertj.core.api.Assertions.assertThat;

import com.techdistribution.inventory.modules.projection.dlq.DlqIncidents;
import java.util.Map;
import java.util.function.LongSupplier;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** Readiness sin MySQL: la base caída o lenta deja el servicio "unavailable". */
class HealthControllerTests {

    @Test
    void databaseFailureMakesTheServiceUnavailable() {
        ResponseEntity<?> response = controller(() -> {
            throw new IllegalStateException("Communications link failure");
        }).ready();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getBody()).isEqualTo(Map.of("status", "unavailable", "service", "inventory-service"));
    }

    @Test
    void slowDatabaseTimesOut() {
        long started = System.nanoTime();
        ResponseEntity<?> response = controller(() -> {
            try {
                Thread.sleep(HealthController.READY_TIMEOUT_MS + 3000);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
            }
            return 0;
        }).ready();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat((System.nanoTime() - started) / 1_000_000).isLessThan(HealthController.READY_TIMEOUT_MS + 2000);
    }

    private static HealthController controller(LongSupplier unresolved) {
        return new HealthController(new DlqIncidents(null) {
            @Override
            public long countUnresolved() {
                return unresolved.getAsLong();
            }
        });
    }
}
