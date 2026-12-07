# Tempo Login evidence

Implements [#87](https://github.com/soodoh/openfit/issues/87). It follows the approved [Email first Login flow](https://github.com/soodoh/openfit/issues/74#issuecomment-7450671146) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract, registration rule or database migration changed.

## What changed

- **Layout:** `/signin` and `/register` show the centered Spotter lockup, a page heading and one Tempo card, in the same order at every width. Guests see the guest header; signed-in tabs, account controls and workout chrome do not appear. The page scrolls on short screens and nothing is pinned to the viewport.
- **Email first:** the labeled Email and Password form comes first, with a filled **Sign in** or **Create account** action. Configured providers follow in their existing order as full-width **Continue with [name]** buttons. The “Or continue with a provider” divider appears only when both groups are present. Beneath the card, Register shows **Back to sign in**. Sign in shows **Create an account** only when email registration is available, or **Set up OpenFit** during confirmed First-user bootstrap.
- **Provider status, Registration policy and bootstrap:** the three states stay distinct.
  - **Loading or unavailable status:** shown at the options area: below the providers on Sign in and at the top of the card on Register. The unavailable notice includes **Retry sign-in options**. Email sign-in and its draft stay available. Register offers no account creation until status is known.
  - **Confirmed disabled email registration:** Register replaces the form with an inline notice and keeps the provider buttons. OIDC buttons describe their published policy (“This provider can also create accounts.” or “For existing accounts only.”). Social providers get no claim, and creation is never inferred from `requestSignUp`.
  - **Confirmed bootstrap:** a notice before the form says the first user becomes the administrator.
- **Feedback:** field errors use the shared inline error, are linked through `aria-describedby`, set `aria-invalid`, and a rejected validation submit focuses the first invalid field. Register shows the current password rules under Password. A rejected or failed email attempt appears beneath the submit action, and a provider failure appears beneath the provider buttons; each restores focus to its action for retry. Pending attempts relabel only their own full-width button (“Signing in…”, “Creating account…”, “Contacting Google…”), without toasts or layout movement. Retry keeps focus in the options area, then moves it to the first provider, or to Email when there are none.
- **Flow contract:** `useLoginFlow` keeps its validation, permissions, overlapping-attempt guard, provider request (`callbackURL: "/"`, `requestSignUp` only when status supplies it), session readiness check and post-authentication routing. Its only change is presentation metadata: an attempt-level error now names its source (`errorFor: "email" | "provider"`). A rejected email attempt and an unready session are reported there rather than as a Password field error.

## Visual baselines

- **Changed:** [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/signin.spec.ts/) `signin-first-user-light.png`. It shows the email-first card at real First-user bootstrap in Light, as a full-page capture. The old reference showed the earlier form without a heading, notice or card. To view old/actual/diff, temporarily restore the PNG from `origin/feat/tempo-redesign-78` and run `apps/openfit/scripts/visual-test.sh app signin.spec.ts`.
- **New:** [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/signin.spec.ts/) `register-closed-providers-dark.png`. It shows Dark `/register` with confirmed disabled email registration, Google and an opted-in OIDC provider. The provider-status request is fulfilled with a fixed payload.
- **Retired:** the 1280px `signin-first-user-light.png`. The phone capture covers the email-first card, and the desktop lane now owns the provider and policy state.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 signin.spec.ts
# Intentionally refresh only the Login references:
apps/openfit/scripts/visual-test.sh app --update signin.spec.ts
```

## Behavior checks

- `src/components/auth/LoginForm.test.tsx` renders the real flow over a fake transport. It covers the heading and lockup, provider order and divider, and bootstrap on both routes. It also covers loading vs. confirmed disabled vs. unavailable status (including invalid payloads), retry with the draft and focus kept, OIDC policy hints, and no account link when registration is closed. Field-error association and first-invalid focus are checked, along with Register password rules. Attempt errors are checked beside their action with values kept and focus returned, and pending labels are checked with stable positions.
- `src/components/auth/UseLoginFlow.test.tsx` adds attempt-source coverage for email rejection and provider failure. The existing discovery, permission, overlap and unmount checks are unchanged.
- `e2e/tests/auth/login.spec.ts` runs in `chromium-no-auth` against the production build.
  - **Fixed sleeps and conditional passes removed:** rejected credentials keep the draft; validation focuses Email, then Password; and the pending sign-in is held at the network boundary to check its label and position before redirecting to `/`.
  - **Provider redirect contract:** the provider status and `/api/auth/sign-in/social` are fulfilled locally. The test asserts the request body (`provider`, `callbackURL: "/"`, no `requestSignUp` outside bootstrap) and follows the returned URL, without live OAuth.
  - **Bootstrap:** from the notice and **Set up OpenFit**, Register sends `requestSignUp: true`.
  - **Short screen:** at 320×400 (a small phone with the keyboard open), keyboard Tab reaches Create account in view at 44px with no horizontal scroll.
  - The existing loading, retry and OAuth-failure checks remain, with updated copy and a scoped provider alert.
- **Shared selectors:** `e2e/auth.setup.ts`, `e2e/utils/auth.helper.ts`, `e2e/pages/login.page.ts`, `logout.spec.ts` and `tempo.spec.ts` now use the exact **Sign in** button and labeled Email and Password fields. The page object asserts field errors through `aria-invalid` and accessible descriptions instead of `.text-destructive` and `.space-y-2`.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-87 --port 3112
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

## Local results

- Lint and `tsc --noEmit` passed.
- Vitest coverage passed 1,339 tests and met all thresholds.
- PR E2E passed 91 cases, with the same four fixture-dependent skips as before. This includes all 14 Login cases, authenticated setup, and Logout.
- The app visual suite matched every reference on two repeats.
- The component suite matched six of seven references. The Dark foundations specimen again showed the [previously documented](tempo-shared-controls.md#visual-evidence) ARM-emulation difference. This slice changes no component, token or style.

The references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.

## Not verified here

- **Physical device:** the keyboard-open check uses a reduced Chromium viewport, not a physical device. On a physical iPhone, open `/signin` and `/register`, focus Email and Password with the software keyboard up, and check that the submit and provider actions scroll into view in portrait and landscape.
- **Live OAuth:** no live provider redirect or callback was exercised. Redirects and callbacks are unchanged and covered only at the request and redirect boundary.
- **Mobile WebKit:** login specs run in Chromium only, as configured for the `chromium-no-auth` project.
