package com.techdistribution.inventory.support;

import java.util.Map;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.mysql.MySQLContainer;

/**
 * MySQL real (misma imagen que environments/development/compose.yml) compartido por todos
 * los contextos de prueba; Flyway aplica las migraciones al arrancar.
 */
@TestConfiguration(proxyBeanMethods = false)
public class MySqlTestcontainer {

    static final MySQLContainer MYSQL = new MySQLContainer("mysql:8.0")
            // Disposable test data; avoid slow Docker Desktop disk initialization.
            .withTmpFs(Map.of("/var/lib/mysql", "rw"))
            .withCommand("--innodb-buffer-pool-size=64M", "--performance-schema=OFF",
                    // Como en compose: la bitácora crea triggers sin SUPER.
                    "--log-bin-trust-function-creators=1")
            .withConnectTimeoutSeconds(300)
            .withDatabaseName("inventory_db")
            .withUsername("inventory_user")
            .withPassword("inventory_password");

    @Bean
    @ServiceConnection
    MySQLContainer mysqlContainer() {
        return MYSQL;
    }
}
