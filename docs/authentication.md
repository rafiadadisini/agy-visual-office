# Authentication and Session Security

This document describes the authentication architecture, password hashing, signed session cookies, rate limiting, route protection, and reverse proxy trust behavior implemented in AGY Visual Office.

## 1. Architecture and Environment Variables

Authentication behavior is controlled by server-side environment variables loaded by `src/lib/auth/config.ts`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `AUTH_ENABLED` | `true` | Enables login enforcement unless trimmed lowercase value is `"false"`. |
| `AUTH_USERNAME` | `admin` | Expected username for login verification. |
| `AUTH_PASSWORD_HASH` | `""` | Stored `scrypt` password hash in `scrypt$<saltHex>$<derivedKeyHex>` format. |
| `AUTH_SECRET` | `""` | HMAC-SHA256 signing key for session cookies (minimum `32` characters). |
| `AUTH_SESSION_TTL_SECONDS` | `43200` | Session lifetime in seconds (`43200` seconds = 12 hours). |
| `TRUST_PROXY` | `false` | Controls whether `X-Forwarded-Proto`, `X-Forwarded-For`, and `X-Real-IP` are trusted. |

The configuration follows a fail-closed model (`isConfigured` in `getAuthConfig()`): when `AUTH_ENABLED` is `true`, authentication is considered configured only if `AUTH_USERNAME` is non-empty, `AUTH_PASSWORD_HASH` passes `isValidPasswordHashFormat()`, and `AUTH_SECRET.length >= 32`. If any requirement is missing or malformed, protected API routes return HTTP `503` and page requests redirect to `/login`.

## 2. Password Hashing (`scrypt`) and Constant-Time Verification

Password hashing and verification are implemented in `src/lib/auth/password.ts` and `src/lib/auth/passwordFormat.ts`.

- **Format**: `scrypt$<saltHex>$<derivedKeyHex>`
- **Salt**: `16` random bytes encoded as hexadecimal (`32` hex characters minimum, even length).
- **Derived Key**: `64` bytes encoded as `128` hexadecimal characters.
- **Scrypt Parameters**: `N = 65536`, `r = 8`, `p = 1`, `maxmem = 134217728` (128 MiB).
- **Verification**:
  - `verifyPassword()` validates format, derives the `64`-byte key using the stored salt, and compares `derivedBuffer` with `expectedBuffer` using `crypto.timingSafeEqual`.
  - `verifyUsernameConstantTime()` hashes both the submitted username and `AUTH_USERNAME` with `SHA-256` and compares the fixed-length digests with `crypto.timingSafeEqual`.

## 3. Signed `HttpOnly` Session Cookie (`HMAC-SHA256`)

Session token creation and verification are implemented in `src/lib/auth/session.ts` using the Web Crypto API (`crypto.subtle` with `HMAC` / `SHA-256`) so verification works consistently across Next.js proxy and Node.js route handlers.

- **Cookie Name**: `agy_session` (`AUTH_COOKIE_NAME`).
- **Token Structure**: `<base64url(payloadJson)>.<base64url(signature)>`
- **Payload Fields**:
  - `u`: Authenticated username (`string`).
  - `iat`: Issued-at Unix timestamp in seconds (`number`).
  - `exp`: Expiration Unix timestamp in seconds (`number`).
- **Verification Rules** (`verifySessionToken()`):
  - Rejects empty tokens, empty `AUTH_SECRET`, malformed two-part structure, invalid Base64URL encoding, invalid HMAC-SHA256 signature, malformed payload fields, or expired tokens (`parsed.exp <= nowSeconds`).
- **Cookie Attributes on Login**:
  - `httpOnly: true`
  - `sameSite: "lax"`
  - `path: "/"`
  - `maxAge: config.ttlSeconds` (default `43200`)
  - `secure: isHttpsRequest(request)`

## 4. In-Memory Login Rate Limiter

Brute-force protection is implemented in `src/lib/auth/rateLimit.ts`:

- **Threshold**: `MAX_LOGIN_ATTEMPTS = 5` failed login attempts within `LOGIN_WINDOW_MS = 60000` (60 seconds).
- **Memory Bound**: `MAX_RATE_LIMIT_ENTRIES = 1024`. Expired entries are pruned on check and record operations. When full, the oldest non-lockout entry is evicted; if all 1024 entries are in active lockout, new failure records are rejected with a safe `Retry-After` duration.
- **Client Identifier (`getClientIdentifier`)**:
  - When `TRUST_PROXY !== "true"`, all direct requests use the shared key `"direct"` so spoofed forwarding headers cannot bypass rate limiting.
  - When `TRUST_PROXY === "true"`, the rightmost valid IPv4/IPv6 address (validated via `node:net` `isIP`) from `X-Forwarded-For` is selected, falling back to `X-Real-IP` if valid, or `"unknown"`.
- **HTTP Behavior**:
  - When blocked, `POST /api/auth/login` returns HTTP `429` with `errorCode: "RATE_LIMITED"` and a `Retry-After` header in seconds.
  - A successful login calls `resetLoginRateLimit(clientKey)` to clear recorded failures for that client.

## 5. Route Protection in `src/proxy.ts`

Global request interception is enforced in `src/proxy.ts` (matching `/((?!_next/static/|_next/image/|(?:icon\\.svg|favicon\\.ico)$).*)`).

### Public Routes Exempted from Authentication

- `/login` and `/login/*`
- `/api/health`
- `/api/auth` and `/api/auth/*`
- `/_next/*`
- `/icon.svg` and `/favicon.ico`

### Protected Route Behavior

When `AUTH_ENABLED` is `true`:

1. If `!config.isConfigured`:
   - `/api/*` requests receive HTTP `503` JSON (`Cache-Control: no-store`).
   - Page requests redirect (`307`) to `/login`.
2. If `agy_session` is missing or invalid:
   - `/api/*` requests receive HTTP `401` JSON (`Cache-Control: no-store`).
   - Page requests redirect (`307`) to `/login`. For non-root paths, `?next=<pathname><search>` is appended, and `/login` validates the `next` parameter via `resolveSafeRedirectPath()` to allow only safe local paths.

## 6. Authentication API Endpoints

All authentication routes run on the `nodejs` runtime with `dynamic = "force-dynamic"` and `Cache-Control: no-store`.

### `POST /api/auth/login`

1. If `AUTH_ENABLED=false`, returns HTTP `200` with `{"authEnabled":false,"authenticated":true,"username":null}`.
2. If `!config.isConfigured`, returns HTTP `503` (`errorCode: "AUTH_NOT_CONFIGURED"`).
3. Evaluates rate limit; returns HTTP `429` (`errorCode: "RATE_LIMITED"`, `Retry-After`) if locked out.
4. Parses JSON body (`username` max `128` chars, `password` max `1024` chars); returns HTTP `400` (`errorCode: "MISSING_CREDENTIALS"`) if missing or invalid.
5. Verifies username and password in constant time; on mismatch records failure and returns HTTP `401` (`errorCode: "INVALID_CREDENTIALS"`) or HTTP `429` if the 5th attempt triggers lockout.
6. Signs session cookie, sets `agy_session`, and returns HTTP `200`:

```json
{"authEnabled":true,"authenticated":true,"username":"admin"}
```

### `POST /api/auth/logout`

Clears `agy_session` (`maxAge: 0`, matching `httpOnly`, `sameSite: "lax"`, `path: "/"`, `secure: isHttpsRequest(request)`) and returns HTTP `200` with `{"authenticated":false}`.

### `GET /api/auth/session`

Returns the current authentication status with HTTP `200`:

- When `AUTH_ENABLED=false`: `{"authEnabled":false,"authenticated":false,"username":null}`.
- When `AUTH_ENABLED=true` and incomplete config: `{"authEnabled":true,"authenticated":false,"username":null}`.
- When `AUTH_ENABLED=true` and configured: `{"authEnabled":true,"authenticated":boolean,"username":string|null}`.

## 7. Runtime Endpoint Guards and `/api/health` Exemption

### Defense in Depth on `/api/runtime` and `/api/runtime/stream`

In addition to `src/proxy.ts`, both `src/app/api/runtime/route.ts` and `src/app/api/runtime/stream/route.ts` invoke `requireApiSession(request)` from `src/lib/auth/requestGuard.ts`:

- Returns HTTP `503` if authentication is enabled but server configuration is incomplete.
- Returns HTTP `401` if the `agy_session` cookie is missing or fails `verifySessionToken()`.
- `GET /api/runtime/stream` also re-validates the session token before broadcasting snapshots and keepalive heartbeats (`isStreamSessionValid`), closing active SSE connections automatically if the token expires or `AUTH_SECRET` is rotated.

### Exemption for `/api/health`

`GET /api/health` (`src/app/api/health/route.ts`) is listed in `PUBLIC_PATHS` in `src/proxy.ts` and performs no filesystem scans or session checks. This allows Docker `HEALTHCHECK` and reverse proxy liveness probes to succeed without credentials.

## 8. Disabled Authentication Mode (`AUTH_ENABLED=false`)

Setting `AUTH_ENABLED=false` bypasses login checks in `src/proxy.ts` and `requireApiSession()`. On the client, `/login` detects `authEnabled: false` from `GET /api/auth/session` and redirects immediately to the dashboard.

Because runtime snapshots expose workspace folder names, Git commit messages, and agent logs (with sensitive secrets redacted), `AUTH_ENABLED=false` should only be used when `BIND_ADDRESS` is restricted to localhost (`127.0.0.1`, `localhost`, or `::1`). Both `install/install.sh` and `install/install.ps1` reject `AUTH_ENABLED=false` for non-localhost bind addresses.

## 9. `TRUST_PROXY` and HTTPS Detection

`isHttpsRequest(request)` in `src/lib/auth/requestGuard.ts` determines whether the `Secure` flag is set on the `agy_session` cookie:

- When `TRUST_PROXY !== "true"`, `X-Forwarded-Proto` headers containing `https` are explicitly ignored (including internal protocol promotion on `nextUrl.protocol`) so clients over plain HTTP do not receive `Secure` cookies that browsers would refuse to store.
- When `TRUST_PROXY === "true"`, the first value of `X-Forwarded-Proto` (if `"https"`) or `request.nextUrl.protocol === "https:"` enables the `Secure` attribute on session cookies and enables IP extraction from `X-Forwarded-For` / `X-Real-IP` for login rate limiting.
