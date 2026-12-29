# Database Setup

## PostgreSQL 17 via Docker Compose

This directory contains the Docker Compose configuration for running PostgreSQL 17.
PostgreSQL 17 is the locked database version for Vrevium HRIS. Do not downgrade the
database image to work around Flyway or driver issues; update the compatible
dependencies instead.

### Prerequisites

- Docker Engine / Docker Desktop installed and running

### Environment Variables

Copy the example environment file and set a local password:

```bash
cd database
cp .env.example .env
# Edit .env with your DB_PASSWORD
```

The Compose file reads `DB_PASSWORD` from `database/.env` or the process
environment. The file is ignored by Git. `backup.sh` and `restore.sh` read
their `PG*` and `APP_STORAGE_ROOT` values from the process environment. None of
these files read the repository root `.env`.

### Starting the Database

```bash
cd database
docker compose up -d
```

### Verifying the Database is Healthy

```bash
docker compose ps
docker exec vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris -c "select version();"
```

The container should show `healthy` status and report PostgreSQL 17.

### Schema Migrations

Flyway is the only schema migration mechanism. Migrations live in
`backend/src/main/resources/db/migration/` and run automatically when the backend
starts. There is no manual `DatabaseInitializer` and Hibernate does not manage the
schema.

Phase 1 creates the module schemas only; it does not create HR business tables.

### Stopping the Database

```bash
cd database
docker compose down
```

### Data Persistence

Database data is persisted in the named volume `vrevium_postgres_data`. Data
survives container restarts and `docker compose down`. Use `docker compose down -v`
only when you intentionally want to delete the local development database.

### Connecting to the Database

```bash
# Using psql inside the container
docker exec -it vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris

# Or from the host (if port 5432 is exposed)
psql -h localhost -U vrevium_app -d vrevium_hris
```
