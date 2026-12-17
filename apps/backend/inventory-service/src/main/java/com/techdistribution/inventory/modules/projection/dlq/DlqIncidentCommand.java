package com.techdistribution.inventory.modules.projection.dlq;

import com.techdistribution.inventory.InventoryServiceApplication;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * Comandos administrativos de incidentes de DLQ. Como los de snapshot, arrancan
 * Inventory sin servidor web, sin consumidor ni publicador, ejecutan y terminan.
 * Mensajes de consola sin acentos por compatibilidad con consolas Windows:
 *
 * <pre>
 * java -jar app.jar list-dlq-incidents
 * java -jar app.jar resolve-dlq-incidents (--id=&lt;n&gt; | --all) [--note=&lt;texto&gt;]
 * </pre>
 *
 * Resolver solo registra que el operador atendió el mensaje (lo corrigió y lo
 * reprocesó, o decidió descartarlo); no reenvía nada a Kafka.
 */
public final class DlqIncidentCommand {

    public static final String LIST = "list-dlq-incidents";
    public static final String RESOLVE = "resolve-dlq-incidents";
    private static final List<String> COMMANDS = List.of(LIST, RESOLVE);
    private static final String RESOLVE_USAGE = "Uso: " + RESOLVE + " (--id=<n> | --all) [--note=<texto>]";

    private DlqIncidentCommand() {
    }

    public static boolean handles(String[] args) {
        return args.length > 0 && COMMANDS.contains(args[0]);
    }

    /** Opciones ya validadas de resolve; {@code id} null significa todos. */
    record ResolveOptions(Long id, String note) {
    }

    /** Valida las opciones de resolve sin arrancar la aplicación; vacío si el uso es incorrecto. */
    static Optional<ResolveOptions> parseResolve(List<String> options) {
        boolean all = options.contains("--all");
        Optional<String> rawId = option(options, "--id=");
        if (all == rawId.isPresent()) {
            return Optional.empty();
        }
        Long id = null;
        if (rawId.isPresent()) {
            try {
                id = Long.parseLong(rawId.get());
            } catch (NumberFormatException invalid) {
                return Optional.empty();
            }
            if (id < 1) {
                return Optional.empty();
            }
        }
        return Optional.of(new ResolveOptions(id, option(options, "--note=").orElse(null)));
    }

    /** Devuelve el código de salida: 0 éxito, 1 nada que resolver, 2 uso incorrecto. */
    public static int run(String[] args) {
        List<String> options = Arrays.asList(args).subList(1, args.length);
        Optional<ResolveOptions> resolve = Optional.empty();
        if (RESOLVE.equals(args[0])) {
            resolve = parseResolve(options);
            if (resolve.isEmpty()) {
                System.err.println(RESOLVE_USAGE);
                return 2;
            }
        }
        ConfigurableApplicationContext context = new SpringApplicationBuilder(InventoryServiceApplication.class)
                .web(WebApplicationType.NONE)
                .properties(
                        "inventory.users-consumer.enabled=false",
                        "inventory.outbox.publisher-enabled=false",
                        "spring.main.banner-mode=off")
                .run();
        try {
            DlqIncidents incidents = context.getBean(DlqIncidents.class);
            if (resolve.isEmpty()) {
                List<DlqIncidents.Incident> open = incidents.listUnresolved();
                System.out.printf("Incidentes de DLQ sin resolver: %d%n", open.size());
                for (DlqIncidents.Incident incident : open) {
                    System.out.printf("#%d %s:%d@%d %s (%d intentos, %s): %s%n", incident.id(),
                            incident.originalTopic(), incident.partition(), incident.offset(), incident.errorType(),
                            incident.attemptCount(), incident.failedAt(), incident.errorMessage());
                }
                return 0;
            }
            int resolved = incidents.resolve(resolve.get().id(), resolve.get().note(), Instant.now());
            System.out.printf("Incidentes resueltos: %d%n", resolved);
            return resolved > 0 ? 0 : 1;
        } finally {
            context.close();
        }
    }

    private static Optional<String> option(List<String> options, String prefix) {
        return options.stream().filter(o -> o.startsWith(prefix)).map(o -> o.substring(prefix.length())).findFirst();
    }
}
