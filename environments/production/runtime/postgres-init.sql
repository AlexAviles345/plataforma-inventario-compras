\set ON_ERROR_STOP on
\set ECHO none
\getenv auth_password AUTH_DB_PASSWORD
\getenv purchases_password PURCHASES_DB_PASSWORD
\getenv auth_db AUTH_DB_NAME
\getenv auth_user AUTH_DB_USER
\getenv purchases_db PURCHASES_DB_NAME
\getenv purchases_user PURCHASES_DB_USER

-- Session lock serializes provisioning without putting CREATE DATABASE in a transaction.
SELECT pg_advisory_lock(7312042026) \g /dev/null

SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'auth_user', :'auth_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'auth_user') \gexec
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L', :'purchases_user', :'purchases_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'purchases_user') \gexec

SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'auth_user') \gexec
SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', :'purchases_user') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'auth_db', :'auth_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'auth_db') \gexec
SELECT format('CREATE DATABASE %I OWNER %I', :'purchases_db', :'purchases_user')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'purchases_db') \gexec

SELECT format('ALTER DATABASE %I OWNER TO %I', :'auth_db', :'auth_user') \gexec
SELECT format('ALTER DATABASE %I OWNER TO %I', :'purchases_db', :'purchases_user') \gexec
-- Each role reaches only its own database, also across environments on one server.
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'auth_db') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'purchases_db') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM %I', :'auth_db', :'purchases_user') \gexec
SELECT format('REVOKE ALL ON DATABASE %I FROM %I', :'purchases_db', :'auth_user') \gexec
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', :'auth_db', :'auth_user') \gexec
SELECT format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO %I', :'purchases_db', :'purchases_user') \gexec

SELECT pg_advisory_unlock(7312042026) \g /dev/null
