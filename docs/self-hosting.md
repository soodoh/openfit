# Self-hosting OpenFit

OpenFit ships as one container image, `ghcr.io/soodoh/openfit` (linux/amd64 and linux/arm64). It keeps everything in SQLite on one data volume, reads its secrets from files, and refuses to start when its configuration is wrong instead of running half-configured.

The reference deployment is [`deploy/compose.yaml`](../deploy/compose.yaml). CI starts that exact file against every image it builds.

## Contract at a glance

|              |                                                                                      |
| ------------ | ------------------------------------------------------------------------------------ |
| Runtime user | `1000:1000` (the image's `bun` user); never override `user`                          |
| Data         | One volume at `/data` (`OPENFIT_DATA_DIR`): `openfit.db` and `uploads/`              |
| Secrets      | Files named by `OPENFIT_*_FILE` variables, e.g. Compose secrets in `/run/secrets`    |
| Port         | `3000` inside the container; the reference file publishes it on `127.0.0.1` only     |
| Probes       | `GET`/`HEAD` `/health/live` and `/health/ready` (`/api/health` is an alias of ready) |
| Startup      | Validate config and data dir (fail closed), migrate, seed, serve                     |

## 1. Deployment directory

```sh
mkdir openfit && cd openfit
curl -fsSLO https://raw.githubusercontent.com/soodoh/openfit/main/deploy/compose.yaml
```

Create `.env` next to it. Compose reads it to fill in the file; none of these values are secret.

```env
OPENFIT_ORIGIN=https://fit.example.com
# Optional:
# OPENFIT_IMAGE=ghcr.io/soodoh/openfit:0.10.0   # pin a version instead of latest
# OPENFIT_HTTP_PORT=3000                        # loopback port your reverse proxy targets
# OPENFIT_DISABLE_REGISTRATION=true
# OPENFIT_TRUSTED_PROXIES=172.18.0.2
```

`OPENFIT_ORIGIN` is the address people open OpenFit at. It must be an `http://` or `https://` origin with no path. Put a TLS-terminating reverse proxy in front of the loopback port for anything reachable beyond your machine.

## 2. Secrets

Every secret is a file. A raw secret in an environment variable, under its new name or its old one, stops startup with a message naming the `*_FILE` variable to use instead. Each file holds one line: trailing newlines are stripped, anything else (leading or trailing spaces, a second line) is refused.

| Secret                              | Variable                                                                                        | Required                    | Generate                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------- |
| Better Auth secret                  | `OPENFIT_BETTER_AUTH_SECRET_FILE`                                                               | yes, at least 32 characters | `openssl rand -base64 48 \| tr -d '\n'` |
| Seeded admin password               | `OPENFIT_ADMIN_PASSWORD_FILE` (with `OPENFIT_ADMIN_USER`)                                       | no                          | choose one                              |
| Google/GitHub/Discord client secret | `OPENFIT_AUTH_GOOGLE_SECRET_FILE` (with `OPENFIT_AUTH_GOOGLE_ID`), likewise `GITHUB`, `DISCORD` | no                          | from the provider                       |
| OIDC client secret                  | `OPENFIT_OIDC_<n>_CLIENT_SECRET_FILE`                                                           | no                          | from your identity provider             |

Create the required one, readable by UID 1000 and by nobody else:

```sh
mkdir -p secrets
openssl rand -base64 48 | tr -d '\n' > secrets/better_auth_secret
sudo chown 1000:1000 secrets/* && sudo chmod 0400 secrets/*
```

An optional feature stays off while its variables are unset. Once you set any of them, all of them must be valid: a client ID without its secret file, or a secret file that is unreadable, stops startup.

To add an optional secret, list it under the service's `secrets:` and the top-level `secrets:` in `compose.yaml`, and point its variable at `/run/secrets/<name>`. For example, the seeded admin:

```yaml
services:
  openfit:
    environment:
      OPENFIT_ADMIN_USER: admin@example.com
      OPENFIT_ADMIN_PASSWORD_FILE: /run/secrets/admin_password
    secrets:
      - better_auth_secret
      - admin_password
secrets:
  admin_password:
    file: ${OPENFIT_SECRETS_DIR:-./secrets}/admin_password
```

**Rotating** a secret: replace the file (same owner and mode) and run `docker compose up -d --force-recreate`. A new Better Auth secret signs everyone out.

## 3. First start

```sh
docker compose up -d
docker compose logs -f openfit
```

The first start migrates the database, seeds the exercise catalog and downloads its images, which takes a minute or two; the container reports healthy once `/health/ready` answers. The first account to register becomes the admin, unless `OPENFIT_ADMIN_USER` seeded one.

If the configuration is invalid, the container exits with status 1 and logs every problem at once:

```text
[openfit] Startup aborted (fail-closed):
Invalid OpenFit configuration:
- OPENFIT_BETTER_AUTH_SECRET_FILE: Secret value is too short (minimum 32 characters required).
```

## 4. Data volume

Everything OpenFit stores lives in `/data`: back up that volume (stop the container first, or copy `openfit.db` with `sqlite3 .backup`). A fresh named volume gets the right owner from the image. A host bind mount must exist and belong to `1000:1000` before the first start; OpenFit never changes ownership itself:

```sh
sudo mkdir -p /srv/openfit && sudo chown 1000:1000 /srv/openfit && sudo chmod 0750 /srv/openfit
```

## 5. Probes

| Path            | Answers                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `/health/live`  | `200 {"status":"ok"}` while the server runs                                                             |
| `/health/ready` | `200 {"status":"ok"}` once the database is open and fully migrated, else `503 {"status":"unavailable"}` |
| `/api/health`   | Same as `/health/ready`, for existing monitors                                                          |

All answer `GET` and `HEAD` with `cache-control: no-store`. The image's `HEALTHCHECK` polls `/health/ready`.

## 6. Configuration reference

| Variable                                                               | Default                                      | Meaning                                                                                  |
| ---------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `OPENFIT_ORIGIN`                                                       | required in production                       | Public origin, used for auth callbacks and redirects                                     |
| `OPENFIT_DATA_DIR`                                                     | `/data` in the image                         | Database and uploads directory (absolute)                                                |
| `OPENFIT_DISABLE_REGISTRATION`                                         | `false`                                      | Block self-service sign-up after the first user, except OIDC providers that allow it     |
| `OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION`                          | `false`                                      | Block only email/password sign-up                                                        |
| `OPENFIT_TRUSTED_PROXIES`                                              | none                                         | Proxy IPs/CIDRs whose `X-Forwarded-For` is trusted for sign-in rate limits               |
| `OPENFIT_CLIENT_IP_HEADER`                                             | none                                         | Read the client IP from this header (e.g. `cf-connecting-ip`), from trusted proxies only |
| `OPENFIT_AUTH_{GOOGLE,GITHUB,DISCORD}_ID`                              | none                                         | OAuth client ID (needs its `*_SECRET_FILE`)                                              |
| `OPENFIT_OIDC_<n>_PROVIDER_ID`, `_CLIENT_ID`, `_ISSUER`                | none                                         | Generic OIDC provider `<n>` (needs `_CLIENT_SECRET_FILE`)                                |
| `OPENFIT_OIDC_<n>_PROVIDER_NAME`, `_SCOPES`, `_ALLOW_ACCOUNT_CREATION` | provider ID, `openid,email,profile`, `false` | Optional OIDC settings                                                                   |
| `OPENFIT_ADMIN_USER`                                                   | none                                         | Email of an admin account to seed (needs `OPENFIT_ADMIN_PASSWORD_FILE`)                  |
| `OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS`                                | `false`                                      | Seed the catalog without downloading images                                              |

Booleans accept `true`/`false` or `1`/`0`. Register `<OPENFIT_ORIGIN>/api/auth/callback/<provider-id>` as the redirect URI with your OAuth or OIDC provider. See the [app README](../apps/openfit/README.md#self-hosted-auth-configuration) for registration and proxy setups.

## 7. Upgrading from images before 0.10.0

Older images ran as root, kept data in `/app/data`, and read secrets from plain environment variables. 0.10.0 refuses to start on the old layout until you make these one-time changes; it never moves or rewrites your data itself.

1. **Move the volume mount** from `/app/data` to `/data`, keeping the same volume:

   ```yaml
   volumes:
     - openfit-data:/data   # was openfit-data:/app/data
   ```

2. **Give the data to UID 1000.** Find the volume name with `docker volume ls`, then:

   ```sh
   docker compose down
   docker run --rm -v <volume>:/data alpine chown -R 1000:1000 /data
   ```

   For a bind mount: `sudo chown -R 1000:1000 <host directory>`.

3. **Move secrets into files** (see section 2) and rename the other variables:

   | Old                                                               | New                                                 |
   | ----------------------------------------------------------------- | --------------------------------------------------- |
   | `BETTER_AUTH_SECRET`                                              | `OPENFIT_BETTER_AUTH_SECRET_FILE` (file)            |
   | `ADMIN_PASSWORD`                                                  | `OPENFIT_ADMIN_PASSWORD_FILE` (file)                |
   | `AUTH_GOOGLE_SECRET`, `AUTH_GITHUB_SECRET`, `AUTH_DISCORD_SECRET` | `OPENFIT_AUTH_*_SECRET_FILE` (file)                 |
   | `OIDC_<n>_CLIENT_SECRET`                                          | `OPENFIT_OIDC_<n>_CLIENT_SECRET_FILE` (file)        |
   | `BETTER_AUTH_BASE_URL` or `VITE_APP_URL`                          | `OPENFIT_ORIGIN`                                    |
   | `DATABASE_URL`                                                    | `OPENFIT_DATA_DIR` (database is `<dir>/openfit.db`) |
   | `ADMIN_USER`                                                      | `OPENFIT_ADMIN_USER`                                |
   | `DISABLE_REGISTRATION`, `DISABLE_EMAIL_PASSWORD_REGISTRATION`     | `OPENFIT_` + same name                              |
   | `TRUSTED_PROXIES`, `CLIENT_IP_HEADER`                             | `OPENFIT_` + same name                              |
   | `AUTH_<P>_ID`, `OIDC_<n>_*` (non-secret)                          | `OPENFIT_` + same name                              |
   | `SKIP_EXERCISE_IMAGE_DOWNLOADS`                                   | `OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS`             |

   Old non-secret names keep working for now and log a deprecation warning; setting both an old and a new name to different values stops startup. Old secret names are refused.

4. Point your monitors at `/health/ready` if you like (`/api/health` still works), then `docker compose up -d`.

## Verification checklist

- [ ] `docker compose ps` shows the container `healthy`.
- [ ] `curl -fsS http://127.0.0.1:3000/health/ready` prints `{"status":"ok"}`.
- [ ] `docker compose exec openfit id -u` prints `1000`.
- [ ] `docker compose logs openfit` shows `[openfit] Starting server...`, no deprecation warnings, and no secret values.
- [ ] `ls -ln secrets/` shows each file owned by `1000 1000` with mode `-r--------`.
- [ ] The app loads at `OPENFIT_ORIGIN` and you can sign in.
