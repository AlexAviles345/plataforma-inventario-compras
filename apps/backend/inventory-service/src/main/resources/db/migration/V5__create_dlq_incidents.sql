-- Incidentes de mensajes enviados a la DLQ del consumidor de usuarios. Mientras haya
-- alguno sin resolver, /health/ready informa "degraded". Se cierran con el comando
-- administrativo resolve-dlq-incidents después de corregir y reprocesar el evento.

CREATE TABLE dlq_incidents (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    consumer_group   VARCHAR(128) NOT NULL,
    original_topic   VARCHAR(255) NOT NULL,
    partition_number INT          NOT NULL,
    offset_value     BIGINT       NOT NULL,
    dlq_topic        VARCHAR(255) NOT NULL,
    error_type       VARCHAR(200) NOT NULL,
    error_message    VARCHAR(500) NOT NULL,
    attempt_count    INT          NOT NULL,
    failed_at        DATETIME(6)  NOT NULL,
    resolved_at      DATETIME(6)  NULL,
    resolution_note  VARCHAR(500) NULL,
    CONSTRAINT pk_dlq_incidents PRIMARY KEY (id),
    CONSTRAINT uq_dlq_incidents_position UNIQUE (consumer_group, original_topic, partition_number, offset_value),
    CONSTRAINT ck_dlq_incidents_attempts CHECK (attempt_count >= 1)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE INDEX ix_dlq_incidents_resolved_at ON dlq_incidents (resolved_at);
