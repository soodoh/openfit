---
"openfit": minor
---

Adopt a strict self-hosting contract: secrets from files, `OPENFIT_*` settings, a non-root container with its data at `/data`, health probes, and fail-closed startup. The image is now published for linux/amd64 and linux/arm64 with provenance and an SBOM. See `docs/self-hosting.md` and the reference `deploy/compose.yaml`.

**Breaking: startup now refuses an invalid configuration.** OpenFit validates every setting before it migrates or serves, prints all problems at once after `[openfit] Startup aborted (fail-closed):`, and exits with status 1. Settings that used to degrade silently now stop startup: a raw secret in the environment, a secret file that is missing, unreadable or too short, a provider with only half its settings (a client ID without its secret, an OIDC provider missing its issuer), a boolean other than `true`/`false`/`1`/`0`, and a data directory the runtime user cannot write. `OPENFIT_ORIGIN` is required in production; `http://` origins remain allowed.

### Upgrading

1. **Change the volume mount from `/app/data` to `/data`** and give the data to the runtime user once (the image now runs as UID/GID 1000, not root):

   ```sh
   docker compose down
   docker run --rm -v <volume>:/data alpine chown -R 1000:1000 /data
   ```

   For a bind mount: `sudo chown -R 1000:1000 <host directory>`. OpenFit never moves or chowns data itself; while the old `/app/data` mount holds a database and `/data` is empty, it refuses to start and prints these commands.

2. **Move every secret into a file**, readable by UID 1000 (for example a Compose secret under `/run/secrets`), and point the `*_FILE` variable at it. The old variables are refused:

   | Old                                                               | New                                                                                                      |
   | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
   | `BETTER_AUTH_SECRET`                                              | `OPENFIT_BETTER_AUTH_SECRET_FILE` (at least 32 characters)                                               |
   | `ADMIN_PASSWORD`                                                  | `OPENFIT_ADMIN_PASSWORD_FILE`                                                                            |
   | `AUTH_GOOGLE_SECRET`, `AUTH_GITHUB_SECRET`, `AUTH_DISCORD_SECRET` | `OPENFIT_AUTH_GOOGLE_SECRET_FILE`, `OPENFIT_AUTH_GITHUB_SECRET_FILE`, `OPENFIT_AUTH_DISCORD_SECRET_FILE` |
   | `OIDC_<n>_CLIENT_SECRET`                                          | `OPENFIT_OIDC_<n>_CLIENT_SECRET_FILE`                                                                    |

3. **Rename the other settings.** The old names still work and log a deprecation warning; an old and a new name with different values stop startup.

   | Old                                                                                                     | New                                                                             |
   | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
   | `BETTER_AUTH_BASE_URL` or `VITE_APP_URL`                                                                                  | `OPENFIT_ORIGIN`                                                                |
   | `DATABASE_URL`                                                                                          | `OPENFIT_DATA_DIR` (the database is `<dir>/openfit.db`; the image sets `/data`) |
   | `ADMIN_USER`                                                                                            | `OPENFIT_ADMIN_USER`                                                            |
   | `DISABLE_REGISTRATION`                                                                                  | `OPENFIT_DISABLE_REGISTRATION`                                                  |
   | `DISABLE_EMAIL_PASSWORD_REGISTRATION`                                                                   | `OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION`                                   |
   | `TRUSTED_PROXIES`                                                                                       | `OPENFIT_TRUSTED_PROXIES`                                                       |
   | `CLIENT_IP_HEADER`                                                                                      | `OPENFIT_CLIENT_IP_HEADER`                                                      |
   | `AUTH_GOOGLE_ID`, `AUTH_GITHUB_ID`, `AUTH_DISCORD_ID`                                                   | `OPENFIT_AUTH_GOOGLE_ID`, `OPENFIT_AUTH_GITHUB_ID`, `OPENFIT_AUTH_DISCORD_ID`   |
   | `OIDC_<n>_PROVIDER_ID`, `_PROVIDER_NAME`, `_CLIENT_ID`, `_ISSUER`, `_SCOPES`, `_ALLOW_ACCOUNT_CREATION` | `OPENFIT_OIDC_<n>_` + the same suffix                                           |
   | `SKIP_EXERCISE_IMAGE_DOWNLOADS`                                                                         | `OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS`                                         |

4. **Health endpoints:** `GET`/`HEAD` `/health/live` and `/health/ready` (`503` until the database is open and migrated), both `cache-control: no-store`. `/api/health` keeps working as an alias of `/health/ready`. The image's `HEALTHCHECK` polls `/health/ready`.

Image tags: every main build is tagged `edge`, `main` and `sha-<7>`; `x.y.z`, `x.y`, `x` and `latest` now move only when a release bumps the version.
