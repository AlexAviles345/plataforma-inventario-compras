package com.techdistribution.inventory.health;

import com.techdistribution.inventory.modules.projection.dlq.DlqIncidents;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Salud del proceso. La readiness consulta MySQL con un límite de 2 s: si no
 * responde devuelve 503 "unavailable"; si responde pero hay incidentes de DLQ sin
 * resolver devuelve 200 "degraded" con su número, para alertar sin sacar el
 * servicio del balanceo.
 */
@RestController
@RequestMapping("/health")
public class HealthController {

    static final long READY_TIMEOUT_MS = 2000;
    private static final String SERVICE = "inventory-service";
    private static final Logger log = LoggerFactory.getLogger(HealthController.class);

    private final DlqIncidents incidents;
    private final ExecutorService probes = Executors.newVirtualThreadPerTaskExecutor();

    public HealthController(DlqIncidents incidents) {
        this.incidents = incidents;
    }

    @GetMapping("/live")
    public Map<String, String> live() {
        return Map.of("status", "ok", "service", SERVICE);
    }

    @GetMapping("/ready")
    public ResponseEntity<Map<String, Object>> ready() {
        long unresolved;
        try {
            unresolved = CompletableFuture.supplyAsync(incidents::countUnresolved, probes)
                    .get(READY_TIMEOUT_MS, TimeUnit.MILLISECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return unavailable();
        } catch (Exception failure) {
            log.warn("Readiness: MySQL no responde ({})", failure.toString());
            return unavailable();
        }
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("status", unresolved > 0 ? "degraded" : "ready");
        body.put("service", SERVICE);
        if (unresolved > 0) {
            body.put("unresolvedDlqIncidents", unresolved);
        }
        return ResponseEntity.ok(body);
    }

    private static ResponseEntity<Map<String, Object>> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .body(Map.of("status", "unavailable", "service", SERVICE));
    }
}
