#!/usr/bin/env python3
"""
Compute per-driver card-only payout contribution from the Bolt Fleet Integration API.

What this script does:
- Authenticates with Bolt OIDC using client_credentials
- Calls a configured Fleet Integration endpoint
- Normalizes rows from common JSON response shapes
- Aggregates by driver
- Prints JSON and CSV

Required env vars:
  BOLT_CLIENT_ID
  BOLT_CLIENT_SECRET
  BOLT_REPORT_URL

Optional env vars:
  BOLT_TIMEOUT=30
  BOLT_VERIFY_SSL=true
"""

from __future__ import annotations

import csv
import json
import os
import sys
from collections import defaultdict
from datetime import datetime
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Iterable, List, Tuple
from urllib.parse import urlencode

import requests


OIDC_URL = "https://oidc.bolt.eu/token"
DEFAULT_TIMEOUT = int(os.getenv("BOLT_TIMEOUT", "30"))
VERIFY_SSL = os.getenv("BOLT_VERIFY_SSL", "true").lower() != "false"


def env_required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise SystemExit(f"Missing required environment variable: {name}")
    return value


def d(value: Any) -> Decimal:
    if value is None or value == "":
        return Decimal("0")
    if isinstance(value, bool):
        return Decimal("0")
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return Decimal("0")


def lower_keys(obj: Dict[str, Any]) -> Dict[str, Any]:
    return {str(k).lower(): v for k, v in obj.items()}


def get_access_token(client_id: str, client_secret: str) -> str:
    payload = {
        "client_id": client_id,
        "client_secret": client_secret,
        "grant_type": "client_credentials",
        "scope": "fleet-integration:api",
    }
    resp = requests.post(
        OIDC_URL,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data=urlencode(payload),
        timeout=DEFAULT_TIMEOUT,
        verify=VERIFY_SSL,
    )
    resp.raise_for_status()
    data = resp.json()
    token = data.get("access_token")
    if not token:
        raise RuntimeError(f"No access_token in auth response: {data}")
    return token


def fetch_report(report_url: str, token: str, start_date: str, end_date: str) -> Any:
    """
    Calls the configured report URL.

    The URL can already contain query params. We append startDate/endDate if absent.
    """
    from urllib.parse import urlparse, parse_qsl, urlunparse

    parsed = urlparse(report_url)
    query = dict(parse_qsl(parsed.query))

    # Add common date params if the URL does not already include them.
    query.setdefault("startDate", start_date)
    query.setdefault("endDate", end_date)

    final_url = urlunparse(
        (
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            parsed.params,
            urlencode(query, doseq=True),
            parsed.fragment,
        )
    )

    resp = requests.get(
        final_url,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        },
        timeout=DEFAULT_TIMEOUT,
        verify=VERIFY_SSL,
    )
    resp.raise_for_status()
    try:
        return resp.json()
    except ValueError:
        raise RuntimeError(f"Expected JSON from {final_url}, got: {resp.text[:500]}")


def find_rows(payload: Any) -> List[Dict[str, Any]]:
    """
    Accepts a range of common API response shapes.

    Supported examples:
      { "items": [ ... ] }
      { "data": [ ... ] }
      { "results": [ ... ] }
      { "rows": [ ... ] }
      [ ... ]
      { "data": { "items": [ ... ] } }
    """
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]

    if not isinstance(payload, dict):
        raise RuntimeError(f"Unsupported payload type: {type(payload)}")

    for key in ("items", "data", "results", "rows", "content"):
        value = payload.get(key)
        if isinstance(value, list):
            return [x for x in value if isinstance(x, dict)]
        if isinstance(value, dict):
            for nested_key in ("items", "data", "results", "rows", "content"):
                nested_value = value.get(nested_key)
                if isinstance(nested_value, list):
                    return [x for x in nested_value if isinstance(x, dict)]

    # Fall back: if the object itself looks like one row, wrap it
    if any(k in payload for k in ("driverId", "driver_id", "driverName", "driver_name")):
        return [payload]

    raise RuntimeError(
        "Could not find row array in API response. "
        "Inspect the raw JSON and update find_rows()."
    )


def pick(obj: Dict[str, Any], *names: str) -> Any:
    lo = lower_keys(obj)
    for name in names:
        if name.lower() in lo:
            return lo[name.lower()]
    return None


def is_card_payment(row: Dict[str, Any]) -> bool:
    value = pick(
        row,
        "paymentMethod",
        "payment_method",
        "paymentType",
        "payment_type",
        "ridePaymentType",
        "ride_payment_type",
    )
    if value is None:
        # If the endpoint is already card-only, keep the row
        return True
    return str(value).strip().lower() in {"card", "in_app", "in-app", "cashless", "online"}


def normalize_row(row: Dict[str, Any]) -> Dict[str, Any]:
    """
    Maps a row into a standard shape using a broad alias set.
    """
    driver_id = pick(row, "driverId", "driver_id", "partnerDriverId", "id")
    driver_name = pick(row, "driverName", "driver_name", "name", "fullName", "full_name")

    normalized = {
        "driver_id": str(driver_id) if driver_id is not None else "",
        "driver_name": str(driver_name) if driver_name is not None else "",
        "card_fares": d(
            pick(
                row,
                "cardFareAmount",
                "card_fare_amount",
                "fareAmount",
                "fare_amount",
                "tripFare",
                "trip_fare",
                "earningsAmount",
                "earnings_amount",
                "netTripAmount",
                "net_trip_amount",
            )
        ),
        "tips": d(pick(row, "tipAmount", "tip_amount", "tips")),
        "bonuses": d(pick(row, "bonusAmount", "bonus_amount", "bonus", "incentiveAmount", "incentive_amount")),
        "tolls": d(pick(row, "tollAmount", "toll_amount", "tollFee", "toll_fee", "airportFee", "airport_fee")),
        "booking_fees": d(pick(row, "bookingFeeAmount", "booking_fee_amount", "bookingFee", "booking_fee")),
        "commission": d(pick(row, "commissionAmount", "commission_amount", "platformFee", "platform_fee")),
        "adjustments": d(
            pick(
                row,
                "adjustmentAmount",
                "adjustment_amount",
                "correctionAmount",
                "correction_amount",
                "refundAmount",
                "refund_amount",
                "manualAdjustment",
                "manual_adjustment",
            )
        ),
    }
    return normalized


def aggregate(rows: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    grouped: Dict[Tuple[str, str], Dict[str, Decimal]] = defaultdict(
        lambda: {
            "card_fares": Decimal("0"),
            "tips": Decimal("0"),
            "bonuses": Decimal("0"),
            "tolls": Decimal("0"),
            "booking_fees": Decimal("0"),
            "commission": Decimal("0"),
            "adjustments": Decimal("0"),
        }
    )

    for row in rows:
        if not is_card_payment(row):
            continue

        nr = normalize_row(row)
        key = (nr["driver_id"], nr["driver_name"])
        if not nr["driver_id"] and not nr["driver_name"]:
            continue

        grouped[key]["card_fares"] += nr["card_fares"]
        grouped[key]["tips"] += nr["tips"]
        grouped[key]["bonuses"] += nr["bonuses"]
        grouped[key]["tolls"] += nr["tolls"]
        grouped[key]["booking_fees"] += nr["booking_fees"]
        grouped[key]["commission"] += nr["commission"]
        grouped[key]["adjustments"] += nr["adjustments"]

    results: List[Dict[str, Any]] = []
    for (driver_id, driver_name), sums in grouped.items():
        net = (
            sums["card_fares"]
            + sums["tips"]
            + sums["bonuses"]
            + sums["tolls"]
            + sums["booking_fees"]
            - sums["commission"]
            + sums["adjustments"]
        )
        results.append(
            {
                "driver_id": driver_id,
                "driver_name": driver_name,
                "card_fares": str(sums["card_fares"]),
                "tips": str(sums["tips"]),
                "bonuses": str(sums["bonuses"]),
                "tolls": str(sums["tolls"]),
                "booking_fees": str(sums["booking_fees"]),
                "commission": str(sums["commission"]),
                "adjustments": str(sums["adjustments"]),
                "net_card_payout": str(net),
            }
        )

    results.sort(key=lambda r: Decimal(r["net_card_payout"]), reverse=True)
    return results


def write_csv(rows: List[Dict[str, Any]], path: str) -> None:
    if not rows:
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(
            "Usage: python bolt_driver_card_payouts.py 2026-04-14 2026-04-21\n"
            "       python bolt_driver_card_payouts.py <startDate> <endDate>"
        )

    # Validate dates early
    start_date = datetime.strptime(sys.argv[1], "%Y-%m-%d").date().isoformat()
    end_date = datetime.strptime(sys.argv[2], "%Y-%m-%d").date().isoformat()

    client_id = env_required("BOLT_CLIENT_ID")
    client_secret = env_required("BOLT_CLIENT_SECRET")
    report_url = env_required("BOLT_REPORT_URL")

    token = get_access_token(client_id, client_secret)
    payload = fetch_report(report_url, token, start_date, end_date)
    rows = find_rows(payload)
    results = aggregate(rows)

    print(json.dumps(results, indent=2, ensure_ascii=False))
    write_csv(results, "bolt_driver_card_payouts.csv")

    fleet_total = sum(Decimal(r["net_card_payout"]) for r in results)
    print(f"\nFleet expected card deposit total: {fleet_total}")
    print("CSV written to: bolt_driver_card_payouts.csv")


if __name__ == "__main__":
    main()



