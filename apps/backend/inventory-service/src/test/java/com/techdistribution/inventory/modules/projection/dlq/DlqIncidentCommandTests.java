package com.techdistribution.inventory.modules.projection.dlq;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** Validación de opciones de resolve-dlq-incidents, sin arrancar la aplicación. */
class DlqIncidentCommandTests {

    @Test
    void acceptsOneIncidentOrAllWithAnOptionalNote() {
        assertThat(DlqIncidentCommand.parseResolve(List.of("--id=3", "--note=Reprocesado")))
                .contains(new DlqIncidentCommand.ResolveOptions(3L, "Reprocesado"));
        assertThat(DlqIncidentCommand.parseResolve(List.of("--all")))
                .contains(new DlqIncidentCommand.ResolveOptions(null, null));
    }

    @Test
    void rejectsAmbiguousOrInvalidSelections() {
        for (List<String> options : List.of(List.<String>of(), List.of("--all", "--id=1"), List.of("--id=x"),
                List.of("--id=0"), List.of("--note=solo nota"))) {
            assertThat(DlqIncidentCommand.parseResolve(options)).as(options.toString()).isEmpty();
        }
    }

    @Test
    void recognizesItsCommandsOnly() {
        assertThat(DlqIncidentCommand.handles(new String[] {"list-dlq-incidents"})).isTrue();
        assertThat(DlqIncidentCommand.handles(new String[] {"resolve-dlq-incidents", "--all"})).isTrue();
        assertThat(DlqIncidentCommand.handles(new String[] {"import-user-snapshot"})).isFalse();
        assertThat(DlqIncidentCommand.handles(new String[0])).isFalse();
    }
}
