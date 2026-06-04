#!/usr/bin/env bash
set -euo pipefail

: "${BOLT_CLIENT_ID:?Missing BOLT_CLIENT_ID}"
: "${BOLT_CLIENT_SECRET:?Missing BOLT_CLIENT_SECRET}"

BASE_URL="https://node.bolt.eu/fleet-integration-gateway"
START_DATE="${1:-2026-04-14}"
END_DATE="${2:-2026-04-21}"

TOKEN="$(
  curl --silent --location --request POST 'https://oidc.bolt.eu/token' \
    --header 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode "client_id=${BOLT_CLIENT_ID}" \
    --data-urlencode "client_secret=${BOLT_CLIENT_SECRET}" \
    --data-urlencode 'grant_type=client_credentials' \
    --data-urlencode 'scope=fleet-integration:api' \
  | python3 -c 'import sys, json; print(json.load(sys.stdin)["access_token"])'
)"

# Keep the list small and practical.
CANDIDATES=(
  "/v1/drivers"
  "/v1/fleets"
  "/v1/earnings"
  "/v1/reports"
  "/v1/payments"
  "/drivers"
  "/fleets"
  "/earnings"
  "/reports"
  "/payments"
  "/driver/earnings"
  "/drivers/earnings"
  "/drivers/earnings-report"
  "/reports/earnings"
  "/reports/driver-earnings"
  "/reports/driver-payments"
  "/payouts"
  "/settlements"
  "/financials"
)

echo "Using base: $BASE_URL"
echo "Testing candidate routes..."
echo

for path in "${CANDIDATES[@]}"; do
  url="${BASE_URL}${path}?startDate=${START_DATE}&endDate=${END_DATE}"
  code="$(
    curl --silent --output /tmp/bolt_probe_body.$$ \
      --write-out "%{http_code}" \
      --location "$url" \
      --header "Authorization: Bearer $TOKEN" \
      --header 'Accept: application/json'
  )"

  body="$(cat /tmp/bolt_probe_body.$$)"
  short="$(printf "%s" "$body" | tr '\n' ' ' | cut -c1-220)"

  printf "%-32s -> %s\n" "$path" "$code"

  # Show anything interesting that isn't just route-not-found.
  if [[ "$code" != "404" ]] || [[ "$short" != *"Route GET:"* ]]; then
    echo "  $short"
    echo
  fi
done

rm -f /tmp/bolt_probe_body.$$