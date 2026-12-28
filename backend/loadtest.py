"""Async REST + WebSocket load test for the Relay chat backend.

Usage:
    cd backend
    .venv/bin/python loadtest.py --url http://localhost:8000 --pairs 10 --messages 5
"""

import argparse
import asyncio
import json
import statistics
import time
import uuid

import httpx
import websockets


def percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, int(len(ordered) * pct / 100))
    return ordered[idx]


async def register_user(client: httpx.AsyncClient, tag: str) -> dict:
    uid = f"{tag}_{uuid.uuid4().hex[:8]}"
    res = await client.post(
        "/api/v1/auth/register",
        json={
            "username": uid,
            "display_name": f"Load {tag}",
            "email": f"{uid}@example.com",
            "password": "password123",
        },
    )
    if res.is_error:
        raise RuntimeError(f"HTTP {res.status_code}: {res.text}")
    return res.json()


async def run_pair(
    pair_idx: int,
    base_url: str,
    ws_base: str,
    messages_per_pair: int,
    ack_latencies: list[float],
    delivery_latencies: list[float],
    read_latencies: list[float],
    errors: list[str],
) -> None:
    async with httpx.AsyncClient(base_url=base_url, timeout=15.0) as client:
        try:
            sender = await register_user(client, f"s{pair_idx}")
            receiver = await register_user(client, f"r{pair_idx}")

            chat_res = await client.post(
                "/api/v1/chats/direct",
                headers={"Authorization": f"Bearer {sender['access_token']}"},
                json={"recipient_id": receiver["user"]["id"]},
            )
            chat_res.raise_for_status()
            chat_id = chat_res.json()["id"]

            sender_ws_url = f"{ws_base}/ws?token={sender['access_token']}"
            receiver_ws_url = f"{ws_base}/ws?token={receiver['access_token']}"

            async with (
                websockets.connect(sender_ws_url) as s_ws,
                websockets.connect(receiver_ws_url) as r_ws,
            ):
                for m_idx in range(messages_per_pair):
                    cid = str(uuid.uuid4())
                    t0 = time.perf_counter()

                    await s_ws.send(
                        json.dumps(
                            {
                                "event": "message.send",
                                "data": {
                                    "client_message_id": cid,
                                    "chat_type": "direct",
                                    "chat_id": chat_id,
                                    "content": f"loadtest pair={pair_idx} msg={m_idx}",
                                },
                            }
                        )
                    )

                    # Wait for sender ack
                    while True:
                        raw = await asyncio.wait_for(s_ws.recv(), timeout=10.0)
                        frame = json.loads(raw)
                        if frame.get("event") == "message.ack":
                            ack_latencies.append((time.perf_counter() - t0) * 1000)
                            break

                    # Wait for receiver live delivery
                    while True:
                        raw = await asyncio.wait_for(r_ws.recv(), timeout=10.0)
                        frame = json.loads(raw)
                        if frame.get("event") == "message.new":
                            delivery_latencies.append((time.perf_counter() - t0) * 1000)
                            break

            # Read chat history (REST)
            t_read = time.perf_counter()
            hist = await client.get(
                f"/api/v1/chats/direct/{chat_id}/messages?limit=30",
                headers={"Authorization": f"Bearer {receiver['access_token']}"},
            )
            hist.raise_for_status()
            read_latencies.append((time.perf_counter() - t_read) * 1000)
        except Exception as exc:
            errors.append(f"pair {pair_idx}: {exc!r}")


async def main() -> None:
    parser = argparse.ArgumentParser(description="Relay chat load tester")
    parser.add_argument("--url", default="http://localhost:8000", help="Backend HTTP URL")
    parser.add_argument("--pairs", type=int, default=10, help="Concurrent chat pairs (2x users)")
    parser.add_argument("--messages", type=int, default=5, help="Messages per pair")
    args = parser.parse_args()

    base_url = args.url.rstrip("/")
    ws_base = base_url.replace("https://", "wss://").replace("http://", "ws://")

    ack_latencies: list[float] = []
    delivery_latencies: list[float] = []
    read_latencies: list[float] = []
    errors: list[str] = []

    print(
        f"Starting load test: {args.pairs} pairs ({args.pairs * 2} WebSocket users), "
        f"{args.messages} messages each -> {base_url}"
    )
    t_start = time.perf_counter()

    await asyncio.gather(
        *(
            run_pair(
                i,
                base_url,
                ws_base,
                args.messages,
                ack_latencies,
                delivery_latencies,
                read_latencies,
                errors,
            )
            for i in range(args.pairs)
        )
    )

    elapsed = time.perf_counter() - t_start
    total_msgs = len(delivery_latencies)
    throughput = total_msgs / elapsed if elapsed > 0 else 0.0

    print("\n--- Load Test Results ---")
    print(f"Duration:          {elapsed:.2f}s")
    print(f"Delivered msgs:    {total_msgs} / {args.pairs * args.messages}")
    print(f"Throughput:        {throughput:.1f} msgs/sec")
    if ack_latencies:
        print(
            f"WS Ack (ms):       avg={statistics.mean(ack_latencies):.1f}  "
            f"p95={percentile(ack_latencies, 95):.1f}  max={max(ack_latencies):.1f}"
        )
    if delivery_latencies:
        print(
            f"E2E Delivery (ms): avg={statistics.mean(delivery_latencies):.1f}  "
            f"p95={percentile(delivery_latencies, 95):.1f}  max={max(delivery_latencies):.1f}"
        )
    if read_latencies:
        print(
            f"History Read (ms): avg={statistics.mean(read_latencies):.1f}  "
            f"p95={percentile(read_latencies, 95):.1f}  max={max(read_latencies):.1f}"
        )
    print(f"Errors:            {len(errors)}")
    for err in errors[:5]:
        print(f"  - {err}")


if __name__ == "__main__":
    asyncio.run(main())
