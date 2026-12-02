# Database Setup

## PostgreSQL via Docker Compose

This directory contains the Docker Compose configuration for running PostgreSQL 14.

**Note:** The spec targets PostgreSQL 17, but Phase 1 uses PostgreSQL 14 due to Flyway version compatibility issues with Spring Boot 3.4.x. PostgreSQL 17 support will be addressed in a later phase when Flyway/Spring Boot versions align.

### Prerequisites

- Docker Engine / Docker Desktop installed and running

### Environment Variables

Create a `.env` file in this directory (or in the repo root) with the following variables:

```env
DB_PASSWORD=your_secure_password_here
DB_USERNAME=vrevium_app
DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris
```

### Starting the Database

```bash
cd database
docker compose up -d
```

### Verifying the Database is Healthy

```bash
docker compose ps
```

The container should show `healthy` status.

### Stopping the Database

```bash
docker compose down
```

### Data Persistence

Database data is persisted in the named volume `vrevium_postgres_data`. Data survives container restarts and `docker compose down`.

### Connecting to the Database

```bash
# Using psql
docker exec -it vrevium-hris-postgres psql -U vrevium_app -d vrevium_hris

# Or from host (if port 5432 is exposed)
psql -h localhost -U vrevium_app -d vrevium_hris
```