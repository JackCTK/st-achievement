# Rebuilds and restarts the API container on this machine.
# The API runs in Docker here; the web workflow on GitHub cannot reach it, so run this
# script alongside a web deploy. The container runs DB migrations on start.

$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    throw "Docker is not running. Start Docker Desktop and run this script again."
}

docker compose up -d --build api
if ($LASTEXITCODE -ne 0) {
    throw "docker compose up failed."
}

docker compose ps api
docker compose logs --tail 40 api
