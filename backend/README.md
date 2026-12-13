# FlashShield backend

Rate-limiting backend for the FlashShield storefront. Implements the exact API the team's React frontend calls.
**Zero dependencies**: only Node's built-in `http`, so there is nothing to `npm install`. Needs Node 18 or newer.

```bash
cd backend
npm start            # http://localhost:5000
npm test             # 31 tests (algorithm unit tests + end-to-end API tests)
npm run demo:boundary
```

## Run with the frontend
Development (two terminals):
```bash
cd backend  && npm start          # API on :5000
cd frontend && npm install && npm run dev   # UI on :5173, Vite already proxies /api to :5000
```
Single-server / deployment: after `npm run build` in `frontend/`, just run `npm start` in `backend/`.
If `../frontend/dist` exists the backend serves it, so one process and one URL serve both the UI and the API.

Environment variables (all optional): `PORT` (5000), `DATA_FILE` (`data/state.json`, or `none` for memory only),
`CORS_ORIGIN` (`*`), `STATIC_DIR`, `BENCHMARK_FILE`.

## Layout
| Path | What it is | Owner |
|---|---|---|
| `src/algorithms/fixedWindow.js` | Fixed Window Counter | **Member 1** |
| `src/algorithms/slidingWindow.js` | Reference version so the app runs end to end | Member 2 replaces |
| `src/algorithms/tokenBucket.js` | Reference version so the app runs end to end | Member 3 replaces |
| `src/algorithms/index.js` | Algorithm registry + config validation | shared |
| `src/routes.js` | All endpoints the frontend uses | shared |
| `src/state.js` | Policy, counters, logs, products, idempotency, JSON-file persistence | shared |

To swap in a different Sliding Window / Token Bucket, keep the same function signature:
`step(state, config, nowMs) -> { allowed, remaining, retryAfterMs, state, details }` and
`describe(state, config, nowMs) -> view for the state endpoint`.

## Endpoints
| Method + path | Used by | Notes |
|---|---|---|
| `GET /api/health` | navbar / footer | `{status, database:{engine}}` |
| `GET /api/products` | storefront | 6 seeded products; stock and `acceptedOrders` update on purchases |
| `GET /api/config`, `PUT /api/config` | navbar | active policy and per-algorithm configs |
| `POST /api/policy/activate` | Admin | persists the global algorithm; clears storefront counters |
| `POST /api/purchase` | Buy Now | uses the active algorithm. 200 allowed / 429 blocked. Honors `Idempotency-Key` |
| `POST /api/test/:algorithm` | algorithm pages | isolated test counters, never changes the global policy |
| `GET /api/algorithms/:algorithm/state` | algorithm pages | `scope=test` or `storefront`, optional `clientId` |
| `GET /api/sliding-window-state` | Sliding Window page | same payload as above |
| `POST /api/simulate` | Simulator | 1-200 requests, optional delay between them |
| `GET /api/dashboard`, `GET /api/logs` | Admin / Logs | computed from the real request log |
| `GET /api/benchmarks` | Comparison | serves `benchmarks/results/benchmark-results.json` when it exists |
| `POST /api/reset` | Admin | clears counters, logs, stats, stock (keeps the policy) |

Every response carries a `message`, and errors use `{error, message}`, which is what the frontend displays.

## Behaviour worth knowing
- **Idempotency**: replaying the same `Idempotency-Key` with the same payload returns the stored response (`replayed: true`) and is not
  counted against the rate limit, logged or deducted from stock again. The same key with a different payload returns 422.
- **Simulator** starts each run from a clean counter for that client, so demos are repeatable. For Token Bucket the form's
  `limit` becomes the bucket capacity and the bucket refills fully once per window (`refill = limit / windowSeconds`).
- **Simulator limits**: total delay `delayMs x (requests - 1)` must be at most 8000 ms, because the frontend aborts requests after 10 s.
- **Concurrency**: rate-limit evaluation is synchronous, so two simultaneous requests cannot both read the same stale counter.
- **Storage**: JSON file with atomic writes (replaces MySQL). Some frontend captions still say "MySQL"; that is only text.
- **Benchmarks page**: shows "No benchmark results yet" until Member 3's script writes `benchmarks/results/benchmark-results.json`.
