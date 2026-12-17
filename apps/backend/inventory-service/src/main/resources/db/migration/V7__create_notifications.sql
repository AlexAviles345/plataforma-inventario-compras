-- Avisos de la aplicación de Inventario para cada usuario. Son propios de este
-- sistema: la consola y Compras guardan los suyos en sus bases.
-- El índice sirve al orden descendente de la lista (cursor = id del último
-- aviso recibido) y al conteo de no leídos.

CREATE TABLE notifications (
    id         BINARY(16)   NOT NULL,
    user_id    BINARY(16)   NOT NULL,
    type       VARCHAR(40)  NOT NULL,
    title      VARCHAR(200) NOT NULL,
    body       VARCHAR(500) NOT NULL,
    link       VARCHAR(300) NULL,
    created_at DATETIME(6)  NOT NULL,
    read_at    DATETIME(6)  NULL,
    CONSTRAINT pk_notifications PRIMARY KEY (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE INDEX ix_notifications_user_created ON notifications (user_id, created_at, id);
