# Manual Testing Guide

> Step-by-step procedures to manually verify the platform's infrastructure
> behavior. Automated equivalents exist for most scenarios (`npm test`,
> `npm run test:e2e`); this guide covers the real-broker and real-signal
> paths that require a running machine.
>
> Commands assume PowerShell on Windows unless stated otherwise.
> All backend commands run from `apps/backend/`.

---

# 0. Prerequisites

1. **Environment file**

   ```powershell
   Copy-Item apps\backend\.env.example apps\backend\.env
   ```

   Then edit `apps/backend/.env`:

   - `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` — from Supabase Dashboard
     → Project Settings → API.
   - Leave `REDIS_URL` / `KAFKA_BROKERS` as-is for the Docker-based flows,
     or point them at managed services.

2. **Docker Desktop** running (`docker info` must succeed).

3. **Infrastructure only** (no local Postgres; Redis/Kafka come from compose):

   ```powershell
   docker compose up -d redis kafka
   ```

4. **Backend build & start (native process)**

   ```powershell
   cd apps/backend
   npm install
   npm run build
   npm run start:prod          # runs node dist/main.js with .env loaded by NestJS ConfigModule
   ```

   > Note: `start:prod` does not auto-load `.env`. For manual runs use:
   >
   > ```powershell
   > Get-Content .env | ForEach-Object { if ($_ -match '^\s*([A-Z_]+)=(.*)$') { [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2]) } }
   > node dist/main.js
   > ```
   >
   > or simply `npm run start:dev` during development (Nest CLI loads `.env`).

5. **Expected boot output (structured, pretty-printed in dev):**

   ```text
   INFO ... Connected to Redis            {"context":"RedisConnectionService"}
   INFO ... Connected to Kafka            {"context":"KafkaConnectionService","brokers":1,"clusterId":"..."}
   INFO ... HTTP listener ready on port 4000 (development)
   ```

---

# 1. Normal startup

**Steps:** follow Prerequisites 3–5.

**Expect:**

- Process stays running, no ERROR lines.
- Both `Connected to Redis` and `Connected to Kafka` appear.

```powershell
curl.exe -s http://localhost:4000/api/v1/health/live
curl.exe -s http://localhost:4000/api/v1/health/ready
```

**Expected:** both return HTTP 200 with envelopes like:

```json
{"success":true,"data":{"status":"ok","details":{"memory_heap":{"status":"up"},"memory_rss":{"status":"up"},"postgres":{"status":"up"},"redis":{"status":"up"},"kafka":{"brokers":1,"status":"up"}}},"message":""}
```

---

# 2. Missing PostgreSQL configuration

**Steps:**

```powershell
node dist/main.js    # without SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY set
```

**Expected:** immediate failure before any connection attempt:

```text
Error: Config validation error: SUPABASE_URL is required...
SUPABASE_SERVICE_ROLE_KEY is required...
```

Same applies for missing `REDIS_URL` and missing `KAFKA_BROKERS`.

---

# 3. Unavailable PostgreSQL

**Steps:** set `SUPABASE_URL=https://nonexistent-host-0000.supabase.co` and a
dummy key, then start the backend.

**Expected:**

- Boot succeeds (the client is lazy; nothing dials Supabase at startup).
- `/api/v1/health/live` → **200**
- `/api/v1/health/ready` → **503**, with details containing:

```json
"postgres": { "reason": "...", "status": "down" }
```

while `redis` and `kafka` remain `"up"`.

---

# 4. Unavailable Redis at boot

**Steps:** set `REDIS_URL=redis://127.0.0.1:6390` (nothing listening) and start.

**Expected:** boot fails fast (within ~8 seconds):

```text
ERROR ... Redis connection failed {"context":"RedisConnectionService"}
Error: Could not connect to Redis at 127.0.0.1: no response within 8000ms
```

This is intentional fail-fast posture: a cache dependency is required to serve.

---

# 5. Unavailable Kafka at boot

**Steps:** set `KAFKA_BROKERS=127.0.0.1:6493` and start.

**Expected:** bounded retries (~5 seconds), then:

```text
ERROR ... Kafka connection failed {"context":"KafkaConnectionService"}
Error: Could not connect to Kafka brokers: Connection error: connect ECONNREFUSED ...
```

---

# 6. Liveness independence (process alive while dependencies die)

**Setup:** full healthy stack running (test 1 passing).

**Steps:** stop one dependency container:

```powershell
docker stop observability-kafka
curl.exe -s -o NUL -w "%{http_code}" http://localhost:4000/api/v1/health/live    # expect 200
curl.exe -s http://localhost:4000/api/v1/health/ready                            # expect 503
```

**Expected:** liveness stays 200 (the Node process is alive), readiness flips
to 503 naming only `kafka` as down.

Repeat the same check with `observability-redis`.

For PostgreSQL there is no local container; simulate an outage by pausing the
Supabase project in the dashboard, or by pointing `SUPABASE_URL` at a dead
host in a second instance.

---

# 7. Recovery after dependency restoration

**Continuing test 6:**

```powershell
docker start observability-kafka
Start-Sleep -Seconds 15        # allow reconnect/backoff windows
curl.exe -s http://localhost:4000/api/v1/health/ready    # expect 200 again
```

**Expected:** readiness returns to 200 **without restarting the backend**.
Repeat with `observability-redis`.

---

# 8. SIGTERM graceful shutdown

Native Windows processes do not receive classic SIGTERM reliably; verify the
real signal path through Docker/Linux:

```powershell
# Full stack (backend containerized)
docker compose up -d --build
docker logs observability-backend --tail 5      # confirm "Connected to ..." lines

docker stop observability-backend               # sends SIGTERM inside the container
docker logs observability-backend --tail 8
```

**Expected log tail (in order):**

```text
INFO ... Kafka connections closed       {"context":"KafkaConnectionService"}
INFO ... Nest application shutdown success / process exit code 0
```

No stack traces, no unhandled errors. `docker inspect --format '{{.State.ExitCode}}' observability-backend`
should show `0`.

On Linux/macOS natively: `kill -TERM <pid>` against `node dist/main.js`
produces the same sequence.

---

# 9. Repeated startup/shutdown cycles

**Steps:**

```powershell
for ($i = 0; $i -lt 3; $i++) {
  $p = Start-Process node -ArgumentList "dist/main.js" -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 6
  curl.exe -s -o NUL -w "cycle ${i}: %{http_code}`n" http://localhost:4000/api/v1/health/ready
  Stop-Process -Id $p.Id -Force          # hard kill; graceful path is covered by test 8
}
```

**Expected:** every cycle reports `200`, boots cleanly, no port-binding
residue (`EADDRINUSE` would indicate leaked listeners).

---

# 10. No credentials in logs

**Steps:** run any of the above, then grep the captured output:

```powershell
node dist/main.js *> boot-output.log
Select-String -Path boot-output.log -Pattern "SERVICE_ROLE|service_role|serviceRoleKey|password|Bearer " 
```

**Expected:** zero matches. Also verify:

- The `Authorization` header never appears in request logs (redacted):
  send `curl.exe -H "Authorization: Bearer secret-token" http://localhost:4000/api/v1`
  and confirm the logged `req.headers.authorization` value is `[REDACTED]`.
- Health responses contain component names/statuses only — never URLs or keys.

---

# 11. Docker healthcheck behavior

```powershell
docker compose up -d --build
Start-Sleep -Seconds 40                                  # allow start_period
docker inspect --format "{{json .State.Health}}" observability-backend
```

**Expected:** `"Status":"healthy"`, based on `/api/v1/health/live`.
The backend container also waits on `redis` and `kafka` service healthchecks
before starting (`depends_on.condition: service_healthy`).

Kill Kafka and re-inspect: the **backend** container must stay `healthy`
(liveness-based) even though `/health/ready` returns 503.

---

# 12. Quick reference — expected behaviors

| Scenario                                   | Boot? | `/live` | `/ready` |
| ------------------------------------------ | ----- | ------- | -------- |
| All infrastructure reachable                | yes   | 200     | 200      |
| Missing env var (any required)              | no    | –       | –        |
| Unreachable Redis/Kafka at boot             | no    | –       | –        |
| Unreachable Supabase at boot (lazy client)  | yes   | 200     | 503      |
| Dependency dies mid-run                     | –     | 200     | 503      |
| Dependency restored mid-run                 | –     | 200     | 200      |
