# Tempo · Login flow study (throwaway prototype)

For [Redesign the Login flow](https://github.com/soodoh/openfit/issues/74): how should people find their sign-in or registration method in Tempo, especially when options are restricted or unknown?

Run from this checkout without installing workspace dependencies:

```sh
bun apps/openfit/src/prototypes/tempo-login/serve.mjs
```

| Layout                                                        | How it works                                                                                                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [A · Email first](http://127.0.0.1:4197/signin?variant=A)     | One centered card. The email form comes first, provider buttons below.                                                                            |
| [B · Side by side](http://127.0.0.1:4197/signin?variant=B)    | Dedicated provider and email panels. Put providers on the left on desktop and first on mobile; collapse to one panel when there's only one group. |
| [C · Choose a method](http://127.0.0.1:4197/signin?variant=C) | Choose email or a provider in one list. The email row expands inline when there are provider alternatives.                                        |

Use the floating bar (or left/right arrows outside inputs) to switch layouts. It also switches route, scenario, and Light/Dark/System preview. The URL records preview settings, never form values. Compare at a narrow phone width and on desktop.

1. Start on Sign in with Registration open. Compare how quickly you find email and a named provider, then follow Create an account.
2. On Register, switch between Registration disabled, OIDC exception, and First-user bootstrap. Compare how the same provider list communicates what account creation can and can’t do. For disabled email registration, use the studio’s **Page** control to open Register directly; the Sign in page intentionally has no Create an account link in that state.
3. Compare Loading options and Options unavailable on both routes. Retry the unavailable state; email sign-in stays usable throughout, and registration isn’t offered until status is known.
4. Submit empty fields for validation. For Sign-in rejected, use the fake details `you@example.test` and `Tempo!123`. For Provider error, press a provider button. Watch where the feedback appears and what you can do next.

The studio reuses the route paths and existing availability relationships, but runs separately to exercise each scenario deterministically. It sends no credentials, calls no API, starts no identity-provider redirects, and stores nothing. Do not enter real credentials. The proposed notices are presentation only: no change to registration policy, email validation, attempt ordering, session readiness, provider payloads, or redirects. The existing public status can advertise OIDC opt-in but doesn't certify social-provider account creation outside bootstrap; provider buttons therefore say “Continue,” not “Create an account.”

Based on the [Tempo tokens](https://github.com/soodoh/openfit/issues/64#issuecomment-7447335689), [Spotter lockup](https://github.com/soodoh/openfit/issues/65#issuecomment-7447358363), and [primitive contract](https://github.com/soodoh/openfit/issues/66#issuecomment-7447484246). This branch is not for merging.
