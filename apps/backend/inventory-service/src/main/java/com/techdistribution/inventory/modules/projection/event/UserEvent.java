package com.techdistribution.inventory.modules.projection.event;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Evento UserCreated/UserUpdated ya validado contra contracts/events/user-event.schema.json. */
public record UserEvent(
        UUID eventId,
        String eventType,
        UUID userId,
        long entityVersion,
        Instant occurredAt,
        UUID correlationId,
        String email,
        String givenNames,
        String firstSurname,
        /** Nulo cuando la persona no tiene segundo apellido. */
        String secondSurname,
        boolean active,
        List<Assignment> assignments) {

    /** Nombre(s) y apellidos separados por un espacio, como lo muestra Auth. */
    public String fullName() {
        return secondSurname == null
                ? givenNames + " " + firstSurname
                : givenNames + " " + firstSurname + " " + secondSurname;
    }

    public record Assignment(String system, String role) {
    }
}
