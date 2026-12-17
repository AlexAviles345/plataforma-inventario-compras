-- Auth reemplazó el nombre visible por nombre(s) y apellidos. La proyección
-- guarda las mismas partes; el nombre completo se arma al consultarlo.
-- Las filas existentes reparten el nombre visible: la primera palabra pasa a
-- nombre(s) y el resto a primer apellido. El siguiente evento de cada usuario
-- las sustituye con los datos de Auth.
ALTER TABLE user_projections
    ADD COLUMN given_names    VARCHAR(100) NULL AFTER email,
    ADD COLUMN first_surname  VARCHAR(100) NULL AFTER given_names,
    ADD COLUMN second_surname VARCHAR(100) NULL AFTER first_surname;

UPDATE user_projections
SET given_names = LEFT(SUBSTRING_INDEX(display_name, ' ', 1), 100),
    first_surname = LEFT(COALESCE(
        NULLIF(TRIM(SUBSTRING(display_name, CHAR_LENGTH(SUBSTRING_INDEX(display_name, ' ', 1)) + 2)), ''),
        'Sin apellido'), 100);

ALTER TABLE user_projections
    MODIFY COLUMN given_names   VARCHAR(100) NOT NULL,
    MODIFY COLUMN first_surname VARCHAR(100) NOT NULL,
    DROP COLUMN display_name;
