#!/usr/bin/env bash
set -euo pipefail

DOCS_URL="https://apidocs.bolt.eu/fleetIntegration/fleetIntegrationGatewayAuth/"
TMP_HTML="/tmp/bolt_docs.html"

echo "Fetching docs page..."
curl -sL "$DOCS_URL" -o "$TMP_HTML"

echo
echo "Looking for JSON spec URLs in the HTML..."
grep -Eo 'https://[^"]+\.json|/[^"]+\.json' "$TMP_HTML" | sort -u || true

echo
echo "Trying likely OpenAPI spec URLs..."
CANDIDATES=(
  "https://apidocs.bolt.eu/fleetIntegration/open-api.json"
  "https://apidocs.bolt.eu/fleetIntegration/openapi.json"
  "https://apidocs.bolt.eu/fleetIntegration/swagger.json"
  "https://apidocs.bolt.eu/fleetIntegration/api-docs.json"
  "https://apidocs.bolt.eu/fleetIntegration/fleetIntegrationGatewayAuth/open-api.json"
  "https://apidocs.bolt.eu/fleetIntegration/fleetIntegrationGatewayAuth/openapi.json"
  "https://apidocs.bolt.eu/fleetIntegration/fleetIntegrationGatewayAuth/swagger.json"
)

FOUND=""

for url in "${CANDIDATES[@]}"; do
  code="$(curl -s -o /tmp/bolt_spec.json -w "%{http_code}" "$url" || true)"
  if [[ "$code" == "200" ]]; then
    if jq empty /tmp/bolt_spec.json >/dev/null 2>&1; then
      echo "Found JSON spec: $url"
      FOUND="$url"
      cp /tmp/bolt_spec.json ./bolt-openapi.json
      break
    fi
  fi
done

if [[ -z "$FOUND" ]]; then
  echo
  echo "No candidate spec URL worked."
  echo "Next step: inspect the docs page source for bundled JS or embedded spec references."
  echo "Saved docs HTML at $TMP_HTML"
  exit 1
fi

echo
echo "Saved spec to ./bolt-openapi.json"
echo
echo "Interesting paths:"
jq -r '
  .paths
  | to_entries[]
  | .key
' ./bolt-openapi.json | grep -Ei 'earning|payment|payout|settlement|report|driver|fleet|financial' || true

echo
echo "All paths saved to ./bolt-paths.txt"
jq -r '.paths | keys[]' ./bolt-openapi.json > ./bolt-paths.txt





export BOLT_CLIENT_ID='ZWlNEk-g5GdJTqJYr4Ok9'
export BOLT_CLIENT_SECRET='yx6T4HDkhsffacNgABThBCn5E1TbPhTAgYnOvos3T1aK-_Hxh2XHXwXWotwP2l2XOkd2ussU5g0LMAvRDL5HPg'