#!/usr/bin/env bash
# Run a full quality analysis: tests with coverage, then the Sonar scanner.
#
#   ./scripts/sonar-scan.sh
#
# Requires (from .env or the environment):
#   SONAR_TOKEN          user token for the SonarQube/SonarCloud project
#   SONAR_HOST_URL       default: http://127.0.0.1:9000 (local container)
#   SONAR_ORGANIZATION   only for SonarCloud
#
# Local server:  docker compose --profile quality up -d sonar-db sonarqube
set -euo pipefail

cd "$(dirname "$0")/.."

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

SONAR_HOST_URL="${SONAR_HOST_URL:-http://127.0.0.1:9000}"
: "${SONAR_TOKEN:?SONAR_TOKEN is required (create one in SonarQube: My Account -> Security)}"

echo "==> generating coverage (backend)"
(cd backend && npm run test:coverage)

echo "==> generating coverage (frontend)"
(cd frontend && npm run test:coverage)

echo "==> running scanner against ${SONAR_HOST_URL}"
SCANNER_ARGS=(
  -Dsonar.host.url="$SONAR_HOST_URL"
  -Dsonar.login="$SONAR_TOKEN"
)
if [ -n "${SONAR_ORGANIZATION:-}" ]; then
  SCANNER_ARGS+=(-Dsonar.organization="$SONAR_ORGANIZATION")
fi

docker run --rm \
  --network notes-app_appnet \
  -v "$PWD:/usr/src" \
  -w /usr/src \
  sonarsource/sonar-scanner-cli:latest \
  "${SCANNER_ARGS[@]}"

echo "==> analysis submitted; open ${SONAR_HOST_URL}/dashboard?id=cohort-10-mern-18272-muhammad"
