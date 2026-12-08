---
"openfit": patch
---

Sign-in rate limits now apply per client instead of to every visitor at once. Before, one person making three wrong guesses every 10 seconds could lock everyone out of signing in, and anyone could make unlimited guesses by sending a new `X-Forwarded-For` value each time. OpenFit now uses the connection address and ignores forwarding headers by default. Behind a reverse proxy or Cloudflare, set the new `TRUSTED_PROXIES` and `CLIENT_IP_HEADER` variables (see the README).
