# Vrevium HRIS

Multi-tenant SaaS HR platform for Indian businesses.

## Quick Start

### Prerequisites

- Java 21
- Maven 3.9+
- Node.js 22+
- Docker Desktop
- Database - PostgreSQL 17 (Docker)

### Start Database

```bash
cd database
cp .env.example .env
# Edit .env with your DB_PASSWORD
docker compose up -d
```

### Start Backend

```bash
cd backend
export DB_PASSWORD=your_password
export DB_USERNAME=vrevium_app
export DB_URL=jdbc:postgresql://localhost:5432/vrevium_hris
export JAVA_TOOL_OPTIONS="-Duser.timezone=Asia/Kolkata"
mvn spring-boot:run
```

### Start Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

### Verify

- Backend health: http://localhost:8080/api/v1/health
- Actuator health: http://localhost:8080/api/v1/actuator/health
- OpenAPI: http://localhost:8080/api/v1/v3/api-docs
- Swagger UI: http://localhost:8080/api/v1/swagger-ui/index.html
- Frontend: http://localhost:5173/dashboard/health

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database Design](docs/DATABASE_DESIGN.md)
- [API Design](docs/API_DESIGN.md)
- [Security](docs/SECURITY.md)

## Development Roadmap

1. **Phase 1** - Project Foundation ✓
2. **Phase 2** - SaaS Multi-Tenant Foundation
3. **Phase 3** - Authentication & Authorization
4. **Phase 4** - Organization & Core HR
5. **Phase 5** - Shift Management
6. **Phase 6** - Attendance Management
7. **Phase 7** - Leave Management
8. **Phase 8** - Dashboards & Final Integration
9. **Phase 9** - Security & Production Readiness

## Technology Stack

| Layer           | Technology                                |
| --------------- | ----------------------------------------- |
| Frontend        | React 18+, TypeScript, Vite, Tailwind CSS |
| Backend         | Java 21, Spring Boot 3.x                  |
| Database        | PostgreSQL 17 (Docker)                    |
| Architecture    | Modular Monolith                          |
| Tenant Strategy | Shared DB / Shared Schema / tenant_id     |

## License

Proprietary - Vrevium
