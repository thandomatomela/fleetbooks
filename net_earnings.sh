# curl --silent --location \
#   'https://node.bolt.eu/fleet-integration-gateway/fleetIntegration/v1/getFleetOrders' \
#   --header "Authorization: Bearer $TOKEN" \
#   --header 'Content-Type: application/json' \
#   --header 'Accept: application/json' \
#   --data "{
#     \"company_id\": \"$BOLT_COMPANY_ID\",
#     \"limit\": 1000,
#     \"offset\": 0,
#     \"start_ts\": 1776124800,
#     \"end_ts\": 1776729600
#   }" \
# | jq '
#   .orders
#   | map(select(
#       ((.payment_method // "") | ascii_downcase) == "card"
#       or
#       ((.payment_method // "") | ascii_downcase) == "in_app"
#       or
#       ((.payment_method // "") | ascii_downcase) == "in-app"
#     ))
#   | group_by(.driver_uuid)
#   | map({
#       driver_uuid: .[0].driver_uuid,
#       driver_name: .[0].driver_name,
#       trips: length,
#       ride_price: (map(.order_price.ride_price // 0) | add),
#       booking_fee: (map(.order_price.booking_fee // 0) | add),
#       toll_fee: (map(.order_price.toll_fee // 0) | add),
#       cancellation_fee: (map(.order_price.cancellation_fee // 0) | add),
#       tip: (map(.order_price.tip // 0) | add),
#       commission: (map(.order_price.commission // 0) | add),
#       net_earnings: (map(.order_price.net_earnings // 0) | add)
#     })
#   | sort_by(-.net_earnings)
# '

#!/usr/bin/env bash

BOLT_CLIENT_ID=ZWlNEk-g5GdJTqJYr4Ok9
BOLT_CLIENT_SECRET=yx6T4HDkhsffacNgABThBCn5E1TbPhTAgYnOvos3T1aK-_Hxh2XHXwXWotwP2l2XOkd2ussU5g0LMAvRDL5HPg
BOLT_COMPANY_ID=101808

set -euo pipefail

: "${BOLT_CLIENT_ID:?Missing BOLT_CLIENT_ID}"
: "${BOLT_CLIENT_SECRET:?Missing BOLT_CLIENT_SECRET}"
: "${BOLT_COMPANY_ID:?Missing BOLT_COMPANY_ID}"

START_TS="${1:-1776124800}"
END_TS="${2:-1776729600}"

TOKEN="$(
  curl --silent --location --request POST 'https://oidc.bolt.eu/token' \
    --header 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode "client_id=${BOLT_CLIENT_ID}" \
    --data-urlencode "client_secret=${BOLT_CLIENT_SECRET}" \
    --data-urlencode 'grant_type=client_credentials' \
    --data-urlencode 'scope=fleet-integration:api' \
  | jq -r '.access_token'
)"

RESPONSE="$(
  curl --silent --location \
    'https://node.bolt.eu/fleet-integration-gateway/fleetIntegration/v1/getFleetOrders' \
    --header "Authorization: Bearer ${TOKEN}" \
    --header 'Content-Type: application/json' \
    --header 'Accept: application/json' \
    --data "{
      \"company_id\": \"${BOLT_COMPANY_ID}\",
      \"limit\": 1000,
      \"offset\": 0,
      \"start_ts\": ${START_TS},
      \"end_ts\": ${END_TS}
    }"
)"

echo "=== RAW RESPONSE ==="
echo "$RESPONSE" | jq .
echo

echo "=== TOP-LEVEL KEYS ==="
echo "$RESPONSE" | jq 'keys'
echo

echo "=== ORDERS COUNT ==="
echo "$RESPONSE" | jq '(.orders // []) | length'
echo

echo "=== PER-DRIVER NET EARNINGS ==="
echo "$RESPONSE" | jq '
  (.orders // [])
  | map(select(
      ((.payment_method // "") | ascii_downcase) == "card"
      or
      ((.payment_method // "") | ascii_downcase) == "in_app"
      or
      ((.payment_method // "") | ascii_downcase) == "in-app"
    ))
  | group_by(.driver_uuid)
  | map({
      driver_uuid: .[0].driver_uuid,
      driver_name: .[0].driver_name,
      trips: length,
      net_earnings: (map(.order_price.net_earnings // 0) | add)
    })
  | sort_by(-.net_earnings)
'