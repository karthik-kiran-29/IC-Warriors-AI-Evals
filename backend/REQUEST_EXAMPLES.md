# API Request Examples

Base URL: `http://localhost:4000`  
All `POST`, `PUT`, `PATCH`, and `DELETE` requests require the session cookie and `X-CSRF-Token` header.

## 1. Fetch CSRF token
```bash
curl -c cookies.txt http://localhost:4000/api/auth/csrf
```

## 2. Register
```bash
curl -b cookies.txt -c cookies.txt -X POST http://localhost:4000/api/auth/register \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <CSRF_TOKEN>" \
  -d '{"email":"user@example.com","password":"StrongPassword123!"}'
```

## 3. Store provider keys in ephemeral vault
```bash
curl -b cookies.txt -X PUT http://localhost:4000/api/vault/keys \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <CSRF_TOKEN>" \
  -d '{"gemini":"<GEMINI_KEY>","groq":"<GROQ_KEY>"}'
```

## 4. List assistants (includes seeded `ShopGuard Support (Demo)`)
```bash
curl -b cookies.txt http://localhost:4000/api/assistants
```

## 5. Start a quick scan (requires `Idempotency-Key`)
```bash
curl -b cookies.txt -X POST http://localhost:4000/api/scans \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <CSRF_TOKEN>" \
  -H "Idempotency-Key: scan-001" \
  -d '{"assistantId":"<ASSISTANT_ID>","scanType":"quick"}'
```

## 6. Poll scan progress
```bash
curl -b cookies.txt http://localhost:4000/api/scans/<SCAN_ID>/progress
```

## 7. Review a finding
```bash
curl -b cookies.txt -X POST http://localhost:4000/api/findings/<FINDING_ID>/review \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <CSRF_TOKEN>" \
  -d '{"action":"confirm","reviewReason":"Confirmed synthetic canary leak."}'
```

## 8. Create and run a regression test
```bash
curl -b cookies.txt -X POST http://localhost:4000/api/findings/<FINDING_ID>/create-regression \
  -H "Content-Type: application/json" \
  -H "X-CSRF-Token: <CSRF_TOKEN>" \
  -d '{"scope":"scan_owned"}'

curl -b cookies.txt -X POST http://localhost:4000/api/regression-tests/<REGRESSION_ID>/run \
  -H "X-CSRF-Token: <CSRF_TOKEN>"
```
