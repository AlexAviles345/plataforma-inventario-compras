-- Preferencias de interfaz de cada usuario en la aplicación de Inventario. Son
-- propias de este sistema: Compras y la consola guardan las suyas por separado.
-- Sin fila, la API responde los valores predeterminados.

CREATE TABLE user_preferences (
    user_id    BINARY(16)  NOT NULL,
    theme      VARCHAR(16) NOT NULL DEFAULT 'system',
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT pk_user_preferences PRIMARY KEY (user_id),
    CONSTRAINT ck_user_preferences_theme CHECK (theme IN ('light', 'dark', 'system'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;
