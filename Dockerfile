# Build a partir da raiz do monorepo (Railway sem "Root Directory" = backend).
# Contexto: repositório inteiro; só copia backend/.
FROM golang:1.25-alpine AS build
WORKDIR /src

COPY backend/go.mod backend/go.sum ./
RUN go mod download

COPY backend/ .
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o /out/migrate ./cmd/migrate

FROM alpine:3.21
RUN apk --no-cache add ca-certificates tzdata
ENV TZ=America/Sao_Paulo
ENV MIGRATIONS_DIR=/app/migrations
WORKDIR /app

COPY --from=build /out/api ./api
# Migrations rodam no preDeployCommand da Railway (ver railway.json)
COPY --from=build /out/migrate ./migrate
COPY --from=build /src/migrations ./migrations
RUN chmod +x ./api ./migrate

USER nobody
EXPOSE 8080
CMD ["./api"]
