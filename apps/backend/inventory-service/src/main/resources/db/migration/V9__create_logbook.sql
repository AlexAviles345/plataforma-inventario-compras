-- Bitácora de Inventory.
--
-- Los cambios de products y stock_adjustments los registran triggers, venga de
-- donde venga el cambio. La aplicación pasa su contexto en variables de sesión
-- (@logbook_*) al describir cada transacción y las borra al terminarla, porque
-- la conexión vuelve al pool. El procedimiento logbook_capture decide el origen:
--   SYSTEM:   usuario de base de la aplicación y contexto de una petición HTTP.
--   JOB:      usuario de la aplicación y contexto de un proceso sin persona.
--   DATABASE: cualquier otro caso, por ejemplo un cambio directo desde un cliente
--             SQL. Se ignora el contexto que declare y se guarda el usuario y el
--             host de la conexión.
-- El usuario de la aplicación es el que ejecuta esta migración (${flyway:user}).
-- Si las migraciones se ejecutan con otro usuario, hay que recrear el
-- procedimiento y el trigger de logbook con el de la aplicación.
--
-- MySQL no expone el id de la transacción sin el privilegio PROCESS: la base
-- genera un UUID en la primera fila de cada transacción y lo guarda en
-- @logbook_transaction_id, que la aplicación borra al terminar la transacción.

CREATE TABLE logbook (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    source           VARCHAR(20)  NOT NULL,
    affected_table   VARCHAR(100) NULL,
    operation        VARCHAR(10)  NULL,
    record_id        VARCHAR(100) NULL,
    module           VARCHAR(100) NOT NULL,
    entity           VARCHAR(100) NULL,
    action           VARCHAR(255) NOT NULL,
    description      TEXT         NULL,
    transaction_id   VARCHAR(36)  NULL,
    request_id       CHAR(36)     NULL,
    previous_data    JSON         NULL,
    new_data         JSON         NULL,
    user_application VARCHAR(100) NULL,
    user_role        VARCHAR(100) NULL,
    db_user          VARCHAR(255) NOT NULL,
    ip               VARCHAR(255) NULL,
    user_agent       TEXT         NULL,
    is_successful    BOOLEAN      NOT NULL DEFAULT TRUE,
    error_message    TEXT         NULL,
    created_at       DATETIME(6)  NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    CONSTRAINT pk_logbook PRIMARY KEY (id),
    CONSTRAINT ck_logbook_source CHECK (source IN ('SYSTEM', 'JOB', 'DATABASE')),
    CONSTRAINT ck_logbook_operation CHECK (operation IS NULL OR operation IN ('INSERT', 'UPDATE', 'DELETE')),
    CONSTRAINT ck_logbook_error CHECK (is_successful OR error_message IS NOT NULL)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE INDEX ix_logbook_created ON logbook (created_at, id);
CREATE INDEX ix_logbook_user ON logbook (user_application, created_at);
CREATE INDEX ix_logbook_record ON logbook (affected_table, record_id, created_at);
CREATE INDEX ix_logbook_action ON logbook (action, created_at);
CREATE INDEX ix_logbook_request ON logbook (request_id);

DELIMITER $$

-- Solo se agregan filas; nadie puede reescribir el origen ni el usuario.
CREATE TRIGGER tr_logbook_guard_insert BEFORE INSERT ON logbook FOR EACH ROW
BEGIN
    SET NEW.db_user = USER();
    IF SUBSTRING_INDEX(USER(), '@', 1) <> '${flyway:user}' THEN
        SET NEW.source = 'DATABASE';
    END IF;
END$$

CREATE TRIGGER tr_logbook_guard_update BEFORE UPDATE ON logbook FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'logbook solo admite inserciones';
END$$

CREATE TRIGGER tr_logbook_guard_delete BEFORE DELETE ON logbook FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'logbook solo admite inserciones';
END$$

-- Captura común. Recibe la fila completa antes y después; en UPDATE guarda solo
-- las columnas que cambiaron y no deja fila si nada cambió.
CREATE PROCEDURE logbook_capture(
    IN p_table VARCHAR(100),
    IN p_entity VARCHAR(100),
    IN p_operation VARCHAR(10),
    IN p_record_id VARCHAR(100),
    IN p_before JSON,
    IN p_after JSON)
capture: BEGIN
    DECLARE before_data JSON DEFAULT p_before;
    DECLARE after_data JSON DEFAULT p_after;
    DECLARE column_keys JSON;
    DECLARE column_path VARCHAR(200);
    DECLARE key_index INT DEFAULT 0;
    DECLARE from_app BOOLEAN DEFAULT COALESCE(
        SUBSTRING_INDEX(USER(), '@', 1) = '${flyway:user}' AND @logbook_source IN ('SYSTEM', 'JOB'), FALSE);

    IF p_operation = 'UPDATE' THEN
        SET before_data = JSON_OBJECT(), after_data = JSON_OBJECT(), column_keys = JSON_KEYS(p_after);
        WHILE key_index < JSON_LENGTH(column_keys) DO
            SET column_path = CONCAT('$.', JSON_UNQUOTE(JSON_EXTRACT(column_keys, CONCAT('$[', key_index, ']'))));
            IF NOT (JSON_EXTRACT(p_before, column_path) <=> JSON_EXTRACT(p_after, column_path)) THEN
                SET before_data = JSON_SET(before_data, column_path, JSON_EXTRACT(p_before, column_path));
                SET after_data = JSON_SET(after_data, column_path, JSON_EXTRACT(p_after, column_path));
            END IF;
            SET key_index = key_index + 1;
        END WHILE;
        IF JSON_LENGTH(before_data) = 0 THEN
            LEAVE capture;
        END IF;
    END IF;

    SET @logbook_transaction_id = COALESCE(@logbook_transaction_id, UUID());

    INSERT INTO logbook (
        source, affected_table, operation, record_id, module, entity, action, description,
        transaction_id, request_id, previous_data, new_data, user_application, user_role,
        db_user, ip, user_agent)
    VALUES (
        IF(from_app, @logbook_source, 'DATABASE'),
        p_table,
        p_operation,
        p_record_id,
        'Catálogo de productos',
        p_entity,
        IF(from_app, COALESCE(NULLIF(@logbook_action, ''), p_operation), p_operation),
        IF(from_app, NULLIF(@logbook_description, ''), NULL),
        @logbook_transaction_id,
        IF(from_app, NULLIF(@logbook_request_id, ''), NULL),
        before_data,
        after_data,
        IF(from_app, NULLIF(@logbook_user_id, ''), NULL),
        IF(from_app, NULLIF(@logbook_user_role, ''), NULL),
        USER(),
        IF(from_app, NULLIF(@logbook_ip, ''), SUBSTRING_INDEX(USER(), '@', -1)),
        IF(from_app, NULLIF(@logbook_user_agent, ''), NULL));
END$$

CREATE TRIGGER tr_logbook_products_insert AFTER INSERT ON products FOR EACH ROW
BEGIN
    CALL logbook_capture('products', 'Producto', 'INSERT', BIN_TO_UUID(NEW.id), NULL, JSON_OBJECT(
        'id', BIN_TO_UUID(NEW.id), 'sku', NEW.sku, 'name', NEW.name, 'unit', NEW.unit,
        'stock_on_hand', NEW.stock_on_hand, 'active', IF(NEW.active, CAST('true' AS JSON), CAST('false' AS JSON)),
        'version', NEW.version, 'created_by', BIN_TO_UUID(NEW.created_by),
        'updated_by', BIN_TO_UUID(NEW.updated_by), 'created_at', NEW.created_at, 'updated_at', NEW.updated_at));
END$$

CREATE TRIGGER tr_logbook_products_update AFTER UPDATE ON products FOR EACH ROW
BEGIN
    CALL logbook_capture('products', 'Producto', 'UPDATE', BIN_TO_UUID(NEW.id), JSON_OBJECT(
        'id', BIN_TO_UUID(OLD.id), 'sku', OLD.sku, 'name', OLD.name, 'unit', OLD.unit,
        'stock_on_hand', OLD.stock_on_hand, 'active', IF(OLD.active, CAST('true' AS JSON), CAST('false' AS JSON)),
        'version', OLD.version, 'created_by', BIN_TO_UUID(OLD.created_by),
        'updated_by', BIN_TO_UUID(OLD.updated_by), 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    JSON_OBJECT(
        'id', BIN_TO_UUID(NEW.id), 'sku', NEW.sku, 'name', NEW.name, 'unit', NEW.unit,
        'stock_on_hand', NEW.stock_on_hand, 'active', IF(NEW.active, CAST('true' AS JSON), CAST('false' AS JSON)),
        'version', NEW.version, 'created_by', BIN_TO_UUID(NEW.created_by),
        'updated_by', BIN_TO_UUID(NEW.updated_by), 'created_at', NEW.created_at, 'updated_at', NEW.updated_at));
END$$

CREATE TRIGGER tr_logbook_products_delete AFTER DELETE ON products FOR EACH ROW
BEGIN
    CALL logbook_capture('products', 'Producto', 'DELETE', BIN_TO_UUID(OLD.id), JSON_OBJECT(
        'id', BIN_TO_UUID(OLD.id), 'sku', OLD.sku, 'name', OLD.name, 'unit', OLD.unit,
        'stock_on_hand', OLD.stock_on_hand, 'active', IF(OLD.active, CAST('true' AS JSON), CAST('false' AS JSON)),
        'version', OLD.version, 'created_by', BIN_TO_UUID(OLD.created_by),
        'updated_by', BIN_TO_UUID(OLD.updated_by), 'created_at', OLD.created_at, 'updated_at', OLD.updated_at),
    NULL);
END$$

-- Los ajustes usan «producto:ajuste» como registro: el id de un producto trae
-- también sus ajustes.
CREATE TRIGGER tr_logbook_stock_adjustments_insert AFTER INSERT ON stock_adjustments FOR EACH ROW
BEGIN
    CALL logbook_capture('stock_adjustments', 'Ajuste de existencias', 'INSERT',
        CONCAT(BIN_TO_UUID(NEW.product_id), ':', BIN_TO_UUID(NEW.id)), NULL, JSON_OBJECT(
            'id', BIN_TO_UUID(NEW.id), 'product_id', BIN_TO_UUID(NEW.product_id),
            'product_version', NEW.product_version, 'adjustment_type', NEW.adjustment_type,
            'previous_stock', NEW.previous_stock, 'new_stock', NEW.new_stock, 'delta', NEW.delta,
            'reason', NEW.reason, 'actor_user_id', BIN_TO_UUID(NEW.actor_user_id),
            'request_id', BIN_TO_UUID(NEW.request_id), 'created_at', NEW.created_at));
END$$

CREATE TRIGGER tr_logbook_stock_adjustments_update AFTER UPDATE ON stock_adjustments FOR EACH ROW
BEGIN
    CALL logbook_capture('stock_adjustments', 'Ajuste de existencias', 'UPDATE',
        CONCAT(BIN_TO_UUID(NEW.product_id), ':', BIN_TO_UUID(NEW.id)), JSON_OBJECT(
            'id', BIN_TO_UUID(OLD.id), 'product_id', BIN_TO_UUID(OLD.product_id),
            'product_version', OLD.product_version, 'adjustment_type', OLD.adjustment_type,
            'previous_stock', OLD.previous_stock, 'new_stock', OLD.new_stock, 'delta', OLD.delta,
            'reason', OLD.reason, 'actor_user_id', BIN_TO_UUID(OLD.actor_user_id),
            'request_id', BIN_TO_UUID(OLD.request_id), 'created_at', OLD.created_at),
        JSON_OBJECT(
            'id', BIN_TO_UUID(NEW.id), 'product_id', BIN_TO_UUID(NEW.product_id),
            'product_version', NEW.product_version, 'adjustment_type', NEW.adjustment_type,
            'previous_stock', NEW.previous_stock, 'new_stock', NEW.new_stock, 'delta', NEW.delta,
            'reason', NEW.reason, 'actor_user_id', BIN_TO_UUID(NEW.actor_user_id),
            'request_id', BIN_TO_UUID(NEW.request_id), 'created_at', NEW.created_at));
END$$

CREATE TRIGGER tr_logbook_stock_adjustments_delete AFTER DELETE ON stock_adjustments FOR EACH ROW
BEGIN
    CALL logbook_capture('stock_adjustments', 'Ajuste de existencias', 'DELETE',
        CONCAT(BIN_TO_UUID(OLD.product_id), ':', BIN_TO_UUID(OLD.id)), JSON_OBJECT(
            'id', BIN_TO_UUID(OLD.id), 'product_id', BIN_TO_UUID(OLD.product_id),
            'product_version', OLD.product_version, 'adjustment_type', OLD.adjustment_type,
            'previous_stock', OLD.previous_stock, 'new_stock', OLD.new_stock, 'delta', OLD.delta,
            'reason', OLD.reason, 'actor_user_id', BIN_TO_UUID(OLD.actor_user_id),
            'request_id', BIN_TO_UUID(OLD.request_id), 'created_at', OLD.created_at),
        NULL);
END$$

DELIMITER ;
