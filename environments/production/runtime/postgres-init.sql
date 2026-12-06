\set ON_ERROR_STOP on
\set ECHO none
\getenv auth_password AUTH_DB_PASSWORD
\getenv purchases_password PURCHASES_DB_PASSWORD

-- Session lock serializes provisioning without putting CREATE DATABASE in a transaction.
SELECT pg_advisory_lock(7312042026) \g /dev/null

SELECT format('CREATE ROLE auth_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'auth_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'auth_user') \gexec
SELECT format('CREATE ROLE purchases_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'purchases_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'purchases_user') \gexec

ALTER ROLE auth_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE purchases_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

SELECT 'CREATE DATABASE auth_db OWNER auth_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'auth_db') \gexec
SELECT 'CREATE DATABASE purchases_db OWNER purchases_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'purchases_db') \gexec

ALTER DATABASE auth_db OWNER TO auth_user;
ALTER DATABASE purchases_db OWNER TO purchases_user;
REVOKE ALL ON DATABASE auth_db FROM PUBLIC;
REVOKE ALL ON DATABASE purchases_db FROM PUBLIC;
REVOKE ALL ON DATABASE auth_db FROM purchases_user;
REVOKE ALL ON DATABASE purchases_db FROM auth_user;
GRANT CONNECT, TEMPORARY ON DATABASE auth_db TO auth_user;
GRANT CONNECT, TEMPORARY ON DATABASE purchases_db TO purchases_user;

SELECT pg_advisory_unlock(7312042026) \g /dev/null
