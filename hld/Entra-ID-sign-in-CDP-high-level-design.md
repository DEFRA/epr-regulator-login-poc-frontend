# Entra ID sign-in on a CDP frontend: high-level design

This is the design for AMCR-662 and answers its ten spike questions: the design for Entra ID sign-in on a CDP frontend (Q1), the code to build it from (Q2), how the service proves its identity to Entra ID (Q3), which environments need real Entra ID and what each needs (Q4 to Q8), and the design document and demo themselves (Q9, Q10). Regulators sign in with Defra's Entra ID using the authorization code flow with PKCE, and on CDP the service proves who it is with a federated credential from AWS instead of a client secret.

The proof-of-concept service from AMCR-671 is `epr-regulator-login-poc-frontend`; its `main` branch has the sign-in code (merged from `elsp-486-entra-claims-poc`). It is deployed to CDP dev. Sign-in against `defradev` is confirmed working locally and on CDP dev; it has not been tested on CDP test yet. Authorisation uses Entra ID app roles, given to people through a `defradev` AD group (Q8). The ELSP-526 spike extends this to regulator nations and levels: both are app roles, and nothing comes from organisation data (see Regulator roles and nations). The ELSP-530 spike answers how developers and automated tests sign in without the real Entra ID (see Signing in without the real Entra ID). Who gets access in production, and how it is removed, belongs to AMCR-540 Q5 and AMCR-541.

## Spike questions at a glance

| #   | Question                                                                 | Answer                                                                                                                                                                                                                                                                                                                                                                                 | Section                                 |
| --- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Q1  | What is the design: components, sign-in flow, where configuration lives? | A Hapi frontend using `@defra/hapi-auth-oidc`, the authorization code flow with PKCE, and a server-side session that holds the claims, and the ID token for sign-out. Configuration is split between CDP app config, CDP secrets and the Entra ID app registration                                                                                                                     | Components, Sign-in flow, Configuration |
| Q2  | Which existing code do we build from?                                    | `@defra/hapi-auth-oidc`, following `waste-disposal-fee-frontend`                                                                                                                                                                                                                                                                                                                       | Decisions                               |
| Q3  | Client secret or federated credential?                                   | A federated credential on CDP; a client secret only for local development                                                                                                                                                                                                                                                                                                              | Decisions                               |
| Q4  | Which environments need real Entra ID for the proof of concept?          | Local, dev and test                                                                                                                                                                                                                                                                                                                                                                    | Environments                            |
| Q5  | Should dev use `defradev` or the stub?                                   | `defradev`. The stub stays for automated tests and offline local work (AMCR-594)                                                                                                                                                                                                                                                                                                       | Environments                            |
| Q6  | What does each environment need?                                         | Its own app registration (local reuses dev's), a redirect URL pair, a federated credential on CDP, a session secret; proxy access is already in place                                                                                                                                                                                                                                  | What each environment needs             |
| Q7  | One `defradev` registration or one each?                                 | One each: dev, test and later perf-test each get their own `defradev` registration, and local reuses dev's. Later, ext-test and prod each get their own in the `Defra` tenant                                                                                                                                                                                                          | One registration per environment        |
| Q8  | How are `defradev` test users created and given app roles, and by whom?  | Dev's registration has two app roles: `Platform.Demo.User`, assigned to the `defradev` group `AAG-Users-EPR-PlatformEngineers`, and `Platform.Demo.Admin`, assigned by CCOE to the `defradev` group `AAG-Users-EPR-Delivery`. Our team owns `AAG-Users-EPR-PlatformEngineers`, so we add and remove testers there ourselves; otherwise it is a ServiceNow request to CCOE, about a day | Authorisation: app roles and AD groups  |
| Q9  | Is there a living design document?                                       | This document, on Confluence (page 6649251306). Still to do: link it from AMCR-498                                                                                                                                                                                                                                                                                                     | Design document and demo                |
| Q10 | Has the design been shown to the team and agreed?                        | Yes — shown to our team on 27 November (ELSP-508) and to the regulator team the same week; both were happy with it (Kevin Rogers, AMCR-662, 2026-12-01)                                                                                                                                                                                                                                | Design document and demo                |

## Decisions

### Q2: build on `@defra/hapi-auth-oidc`

Use CDP's `@defra/hapi-auth-oidc` library (version 0.6.1 in the proof of concept). It runs the sign-in flow, PKCE and token checks, and supports a federated credential through its `WebIdentityTokenProvider`. `waste-disposal-fee-frontend` already uses it with a federated credential on CDP, so it is the reference app.

| Candidate                                                    | Decision                                                                                               |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `@defra/hapi-auth-oidc` (CDP)                                | **Chosen.** Supports a federated credential (AWS STS) on CDP and a client secret for local development |
| `@defra/hapi-oidc-auth` (pesticides team)                    | Not chosen. Client secret only: no AWS STS or federated credential support                             |
| `epr-frontend` `src/server/auth/plugins/entra-id.js` (Re-Ex) | Not chosen. Re-Ex's own code, not a shared library, and it uses a client secret                        |

> **Watch the names.** `@defra/hapi-auth-oidc` and `@defra/hapi-oidc-auth` differ only in word order and are easily confused. Only the first uses AWS STS: version 0.6.1 depends on `@aws-sdk/client-sts` and calls `GetWebIdentityToken` in `src/providers/web-identity.js`. `@defra/hapi-oidc-auth` 0.4.0 has no AWS dependency and requires a `clientSecret`. Always write the full package name.

### Q3: a federated credential, not a client secret

On CDP the service asks AWS STS for a short-lived token for its ECS task role and sends it to Entra ID as `client_assertion` in place of a client secret. Entra ID trusts the token because the app registration holds a federated credential that names the STS issuer, the task role ARN and an agreed audience.

- **Why:** a client secret expires and has to be rotated; Re-Ex's production secret expired on 07/11/2026. A federated credential leaves nothing to store or rotate, and Microsoft recommends it.
- **Every CDP environment uses it,** including dev, test and perf-test, which sign in against the `defradev` tenant.
- **Local development only** uses a short-lived client secret on dev's `defradev` registration, because a laptop has no AWS task role. It never goes into CDP.
- **The AWS side is already in place:** CDP has set up outbound identity federation, the `sts:GetWebIdentityToken` permission and the proxy allow-list globally, so nothing needs requesting.

## At a glance

```mermaid
flowchart LR
    B["Browser<br/>holds cookies, never tokens"] <--> FE
    subgraph CDP["CDP (AWS)"]
        FE["CDP frontend<br/>Hapi frontend on ECS<br/>@defra/hapi-auth-oidc<br/>(the part we write)"]
        SS[("Session store<br/>claims and ID token")]
        STS["AWS STS<br/>proves who it is"]
        P["Outbound proxy<br/>reaches Microsoft"]
        FE --> SS
        FE --> STS
        FE --> P
    end
    subgraph E["Entra ID"]
        SI["Sign-in and MFA<br/>issues the tokens"]
        AR["App registration<br/>redirect URLs, App ID URI,<br/>federated credential"]
    end
    B -. "sent to Microsoft to sign in" .-> SI
    P --> SI
```

The frontend is the only part we write. It reaches Entra ID through the CDP outbound proxy, and proves who it is with a token from AWS STS (the Q3 decision) instead of a stored secret.

## Components

Seven parts work together; only the frontend is code we write.

| Component           | What it is                                                                                                                | What it does in sign-in                                                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Regulator's browser | The regulator's own browser                                                                                               | Follows redirects between the frontend and Entra ID; holds the session cookie and, during sign-in, a short-lived encrypted sign-in cookie, never tokens |
| CDP frontend        | A Hapi app on AWS ECS Fargate (in the proof of concept, `epr-regulator-login-poc-frontend`) using `@defra/hapi-auth-oidc` | Starts sign-in, receives the code back, exchanges it for tokens, checks them and keeps the user's claims in the session                                 |
| Session store       | `@hapi/yar`, always stored server-side: Redis on CDP, memory locally                                                      | Keeps the user's claims between page loads, and the ID token for sign-out; the access and refresh tokens are never stored                               |
| Entra ID            | Defra's identity service: the `Defra` tenant for ext-test and prod, `defradev` for local, dev, test and perf-test         | Signs the regulator in (including MFA), then issues an ID token and an access token                                                                     |
| App registration    | Entra ID's record of the service                                                                                          | Holds the client ID, the allowed redirect URLs, the Application ID URI and the federated credential                                                     |
| AWS STS             | AWS's token service, called with the ECS task role                                                                        | Gives the frontend a short-lived token that proves which service it is, so no client secret is needed                                                   |
| CDP outbound proxy  | CDP's egress proxy                                                                                                        | Lets the frontend reach `login.microsoftonline.com` and AWS STS; already allowed globally by CDP                                                        |

## Sign-in flow

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant FE as CDP frontend
    participant STS as AWS STS
    participant E as Entra ID
    B->>FE: open a page
    FE->>STS: ask for a task role token
    STS-->>FE: AWS token, cached
    FE-->>B: redirected to Entra ID with a PKCE challenge
    B->>E: sign in and MFA
    E-->>FE: code sent back via the browser
    FE->>E: code, PKCE verifier and AWS token
    E-->>FE: ID and access tokens
    FE->>FE: validate the tokens
    FE-->>B: claims saved, cookie set
```

The frontend fetches the AWS token when sign-in starts and caches it (it lasts 5 minutes), then sends it in place of a client secret when it exchanges the code (steps 5 and 6 in the next section).

## How sign-in works, step by step

A regulator is signed in after nine steps. The only one they see is the Microsoft sign-in page.

1. **The regulator opens a page that needs sign-in.** The frontend finds no session and starts sign-in.
2. **The frontend sends the browser to Entra ID.** The request carries the client ID, the return address `/signin-oidc`, the scopes it wants, and a one-time PKCE challenge, state and nonce that tie the reply to this request. The library keeps the matching PKCE verifier, state and nonce in a short-lived encrypted sign-in cookie, which it clears once the regulator is back.
3. **The regulator signs in at Microsoft.** They enter their Defra account and complete MFA. If they are already signed in to Defra services, this step may pass without a prompt.
4. **Entra ID sends the browser back.** It returns to `/signin-oidc` with a one-time code and the state from step 2.
5. **The frontend proves who it is.** It gets a short-lived token from AWS STS for its ECS task role, which takes the place of a client secret (Q3). The library fetches it when sign-in starts and caches it. The token lasts 5 minutes, so if it is within a minute of expiring here, the library fetches a new one.
6. **The frontend exchanges the code for tokens.** Through the CDP outbound proxy it sends Entra ID the code, the PKCE verifier and the STS token. Entra ID checks the STS token against the federated credential on the app registration: the issuer, task role ARN and audience must all match.
7. **Entra ID returns an ID token and an access token.** The ID token says who the regulator is. The access token is issued for the service's own API scope, `api://<client id>/.default`.
8. **The frontend checks the tokens.** The library checks the state and the ID token's issuer, audience, expiry and nonce. It does not check the ID token's signature: the token comes straight from Entra ID's token endpoint over HTTPS, which OpenID Connect allows. The frontend then reads the user's claims, such as `oid`, name and email.
9. **The regulator is signed in.** The frontend keeps the claims, and the ID token for sign-out, in the server-side session, discards the access and refresh tokens, and gives the browser a session cookie.

Locally the same flow runs against `defradev`, except that step 5 uses a short-lived client secret (`ENTRA_ID_CREDENTIAL_TYPE=secret`), because a laptop has no AWS task role. It uses dev's registration, which only allows `https` redirect URLs, so run the app with `npm run dev:https`: it puts an HTTPS proxy on port 3000 in front of the app on port 3001.

## Sign-out and session expiry

Clicking **Sign out** ends our session and the Microsoft session. A timeout ends only our session: the regulator sees a signed-out page, but if they click **Sign in again** they are signed straight back in, because the Microsoft session is still active. See [Options for a timed-out session](#options-for-a-timed-out-session).

### Signing out

1. The regulator clicks **Sign out**, which goes to `/logout`.
2. The frontend deletes the server-side session.
3. The frontend sends the browser to Entra ID's sign-out page, so the Microsoft session ends too. It sends a `logout_hint` to say which account to sign out, and the ID token (`id_token_hint`) unless it is too long for the address.
4. Entra ID returns the browser to `/signed-out`, an open page that confirms they are signed out. This address must be registered on the app registration.

**Microsoft's "Pick an account" page.** Microsoft may ask which account to sign out in step 3. To skip this, add the optional claim `login_hint` to the ID token on the app registration. The frontend already sends it as `logout_hint` when it is there. This was tested on dev; the account name or ID token alone did not skip the page. The options below compare the two.

### Sign-out options

The app always signs the user out of itself and sends them to Entra ID. The options differ in what the regulator sees at Microsoft, and in whether the app registration needs a change.

|                         | Option A: Microsoft account picker                                                                                                 | Option B: sign out directly (`login_hint` claim)                                           | Option C: sign out of the app only              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| What the regulator sees | Microsoft's "Pick an account" page when more than one account is signed in on the browser. One click on their account signs it out | No Microsoft page. Straight to "You have signed out"                                       | Straight to "You have signed out"               |
| Microsoft session ended | Yes, after the click                                                                                                               | Yes, for the current account only                                                          | No. Signing in again may not ask for a password |
| App registration change | None                                                                                                                               | Add the optional claim `login_hint` to the ID token (a ServiceNow request per environment) | None                                            |
| App code                | Redirect to the Entra logout URL                                                                                                   | Redirect with `logout_hint` set to the `login_hint` claim                                  | Redirect to `/signed-out`                       |
| Status                  | Works with the current code when the claim is not present                                                                          | **Tested on dev, works.** The code uses this option when the claim is in the token         | Not built                                       |

**How option B works.** Entra ID only skips the account picker when it knows which account to sign out. The documented way is the `logout_hint` parameter, filled with the value of the `login_hint` optional claim. The claim is an opaque value that Entra ID adds to the ID token once the app registration asks for it. At sign-in the app saves the claim in the server-side session, and at sign-out it adds it to the logout URL.

**How the code differs.** Both options use the same `/logout` handler. Option B adds the saved hint to the URL. Without it the URL has no hint, so Microsoft has to ask.

Option A, with the account picker. The app only clears its session and redirects:

```js
export const logoutController = {
  handler(request, h) {
    request.yar.reset()
    const url = new URL(`${authority}/oauth2/v2.0/logout`)
    url.searchParams.set('post_logout_redirect_uri', `${baseUrl}/signed-out`)
    return h.redirect(url.href)
  }
}
```

Option B, without the account picker. At sign-in the app saves the `login_hint` claim, and at sign-out it sends it as `logout_hint`:

```js
// sign-in callback
const logoutHint = claims.login_hint ?? claims.preferred_username
request.yar.set('logoutHint', logoutHint)

// logout handler
const logoutHint = request.yar.get('logoutHint')
request.yar.reset()
const url = new URL(`${authority}/oauth2/v2.0/logout`)
url.searchParams.set('logout_hint', logoutHint)
url.searchParams.set('post_logout_redirect_uri', `${baseUrl}/signed-out`)
return h.redirect(url.href)
```

The only code difference is the saved hint and one extra query parameter. The picker disappears only when the claim is in the token, which needs the registration change. With the fallback to the UPN, the code runs but Microsoft ignores the hint and shows the picker.

**How the app registration differs.** Both options need the same base registration: the sign-in redirect URL, the sign-out return URL `/signed-out`, access token version 2, the Application ID URI and the federated credential. Option B adds one setting.

| Setting                                                          | Option A | Option B                                                     |
| ---------------------------------------------------------------- | -------- | ------------------------------------------------------------ |
| Redirect URLs (`/signin-oidc`, `/signed-out`)                    | Yes      | Yes                                                          |
| Access token version 2, Application ID URI, federated credential | Yes      | Yes                                                          |
| Optional claim `login_hint` on the ID token                      | Not set  | Set (Token configuration, Add optional claim, token type ID) |

In the manifest the portal writes this under `optionalClaims`:

```json
"optionalClaims": {
  "idToken": [
    { "name": "login_hint", "essential": false, "source": null, "additionalProperties": [] }
  ]
}
```

No new API permissions are needed, and the claim holds no extra personal data. Rolling back is removing the claim, after which sign-out shows the picker again.

**What did not work, tested on dev:** sending the user's name (the UPN, `preferred_username`) as `logout_hint`, or sending the ID token as `id_token_hint`. In both cases Microsoft still showed the account picker. The app still sends both when it has them (the UPN is the fallback when the claim is missing). They do no harm, but they are not what makes option B work, and `id_token_hint` puts the ID token in the logout URL, so it is a candidate for removal.

**Which to use.** Option B gives the cleanest sign-out and needs one small registration change per environment. Option A needs nothing and is acceptable when the regulator only has one account signed in. Option C is not recommended, because the Microsoft session stays active.

Pages still on Azure use B2C, so signing out of CDP does not sign the regulator out of them. That is already a known problem under B2C (AMCR-545, AMCR-546) and is out of scope here.

### When the session times out

The server enforces the time limits, which can be set for each environment in CDP app config (in milliseconds).

| Limit                     | Default   | Setting                                                            |
| ------------------------- | --------- | ------------------------------------------------------------------ |
| Time without activity     | 4 hours   | `SESSION_CACHE_TTL` and `SESSION_COOKIE_TTL` (the shorter applies) |
| Warning before the end    | 2 minutes | `SESSION_TIMEOUT_WARNING_WINDOW`                                   |
| Maximum time from sign-in | 8 hours   | `SESSION_MAX_AGE`                                                  |

1. **Activity keeps the session going.** Opening a protected page renews it, and so does using the mouse, keyboard, scroll or touch.
2. **A warning appears before the end.** It counts down and offers **Stay signed in** or **Sign out**. Near the maximum time it offers only **Sign out**.
3. **At zero, our session ends.** The regulator sees "Your session has ended" (`/session-expired`) with a link to sign in again.
4. **The Microsoft session stays active.** Only the **Sign out** button goes to Entra ID's sign-out page. If the regulator clicks **Sign in again**, Entra ID signs them back in automatically, without asking for a password.

### Options for a timed-out session

Today a timeout ends only our session. To make the next sign-in ask for credentials, there are two options:

1. **Force a sign-out at Entra ID.** At zero, send the browser through the same Entra ID sign-out as the **Sign out** button. This ends the Microsoft session, so every app using that session is signed out too. A guest account sees the "Pick an account" page.
2. **Force re-authentication on the next sign-in.** Update `@defra/hapi-auth-oidc` so the sign-in request can carry `max_age=0` (or `prompt=login`). Entra ID then asks for credentials even when the Microsoft session is active, and other apps are not signed out. The library cannot send these parameters today.

Without JavaScript there is no warning, but the session still ends on time.

Tokens are not refreshed: the access and refresh tokens are not kept, and the ID token is kept only for sign-out. A service that later calls an API with the access token will need to store and refresh tokens, and the tenants would then need to allow refresh tokens for the app.

## Where each piece of configuration lives

We control the first three rows. The app registration is a set of requests to CCOE, which take weeks. The AWS side is already set up globally by CDP.

| What                                                                                                                                                                                                                                                                                                                  | Where it lives                                                      | Who changes it                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------- |
| `ENTRA_ID_AUTHORITY` (holds the tenant ID), `ENTRA_ID_CLIENT_ID`, `ENTRA_ID_API_SCOPE`, `ENTRA_ID_CREDENTIAL_TYPE`, `FEDERATED_CREDENTIALS_AUDIENCE`, `APP_BASE_URL`, `ENTRA_ID_REQUIRED_ROLE`, `ENTRA_ID_ADMIN_ROLE`, `SESSION_CACHE_TTL`, `SESSION_COOKIE_TTL`, `SESSION_MAX_AGE`, `SESSION_TIMEOUT_WARNING_WINDOW` | CDP app config, one set per environment                             | Us                                      |
| Session cookie password (`SESSION_COOKIE_PASSWORD`)                                                                                                                                                                                                                                                                   | CDP secrets, per environment                                        | Us                                      |
| Client secret for local development (`ENTRA_ID_CLIENT_SECRET`)                                                                                                                                                                                                                                                        | A developer's local environment file, `defradev` only, never in CDP | Us                                      |
| Redirect URL `/signin-oidc`, sign-out return `/signed-out`, access token version 2, Application ID URI, federated credential                                                                                                                                                                                          | Entra ID app registration, one per environment                      | Entra team, through ServiceNow requests |
| ECS task role, `sts:GetWebIdentityToken` permission, outbound identity federation                                                                                                                                                                                                                                     | The CDP AWS account for each environment                            | Already set up globally by CDP          |
| `login.microsoftonline.com` and AWS STS allowed out                                                                                                                                                                                                                                                                   | CDP outbound proxy                                                  | Already set up globally by CDP          |

The audience must be the same in `FEDERATED_CREDENTIALS_AUDIENCE` and on the federated credential. The redirect URLs are built from `APP_BASE_URL` and matched exactly. A typo in either breaks sign-in. `ENTRA_ID_API_SCOPE` needs the Application ID URI to be set on the registration: without it Entra ID rejects sign-in. If `ENTRA_ID_API_SCOPE` is left empty, sign-in works but no roles arrive, so every page that needs a role gives the 403 page.

## Environments (Q4 and Q5)

| Environment | Tenant                    | Real Entra ID for the proof of concept?                                     | How the service proves its identity                                     |
| ----------- | ------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Local       | `defradev`                | **Yes.** Developers build and debug against it                              | Client secret in a local `.env` file                                    |
| dev         | `defradev` (not the stub) | **Yes.** The first CDP environment, where it is developed and shown working | Federated credential                                                    |
| test        | `defradev`                | **Yes.** Where testers and the wider team see it working                    | Federated credential                                                    |
| perf-test   | `defradev`                | Not for the proof of concept                                                | Federated credential, when needed                                       |
| ext-test    | `Defra`                   | Not for the proof of concept                                                | Federated credential; registration by change request, which takes weeks |
| prod        | `Defra`                   | Not for the proof of concept                                                | As ext-test                                                             |

**Q4: local, dev and test need real Entra ID.** Local is where the sign-in is built. dev and test run on CDP, so they are where the federated credential and the proxy are proved, and where other people can see it working.

**Q5: dev uses `defradev`, not the stub.** AMCR-592 took Re-Ex's mapping, which puts dev on a stub, but CDP does not require one:

- CDP's docs use a stub in dev for Defra ID only, and CDP's proxy allows `login.microsoftonline.com` in every environment.
- Re-Ex's page gives no reason for its dev stub, and its `defradev` registration lists a dev callback anyway. FCP Single Front Door uses a real `defradev` registration in dev.
- With a stub in dev, the federated credential and the proxy would first be tried in test.

The stub (AMCR-594) stays for automated tests, and for local work where a developer cannot reach `defradev`.

## What each environment needs (Q6)

| Need             | Local                                                                                          | dev                                                                                                                                | test                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| App registration | Dev's registration (Q7)                                                                        | Its own `defradev` registration                                                                                                    | Its own `defradev` registration                                                                   |
| Redirect URLs    | `https://localhost:3000/signin-oidc` and `/signed-out`                                         | `https://epr-regulator-login-poc-frontend.dev.cdp-int.defra.cloud/signin-oidc` and `/signed-out`                                   | `https://epr-regulator-login-poc-frontend.test.cdp-int.defra.cloud/signin-oidc` and `/signed-out` |
| Proving identity | Client secret                                                                                  | Federated credential for the dev task role                                                                                         | Federated credential for the test task role                                                       |
| Secrets          | `ENTRA_ID_CLIENT_SECRET` and `SESSION_COOKIE_PASSWORD` in a local `.env` file, never committed | `SESSION_COOKIE_PASSWORD` in CDP secrets; no client secret                                                                         | Same as dev                                                                                       |
| Proxy access     | None needed                                                                                    | `login.microsoftonline.com` and AWS STS, already allowed by CDP                                                                    | Same as dev                                                                                       |
| App config       | Local `.env` file                                                                              | CDP app config: `ENTRA_ID_AUTHORITY`, `ENTRA_ID_CLIENT_ID`, `ENTRA_ID_API_SCOPE`, `FEDERATED_CREDENTIALS_AUDIENCE`, `APP_BASE_URL` | Same as dev, with test values                                                                     |

The hostnames follow CDP's `<service>.<env>.cdp-int.defra.cloud` pattern; check each one on the CDP portal before raising the request. If the federated credential cannot be made to work in an environment, the fallback is a client secret held in that environment's CDP secrets, never in code or config files.

## One registration per environment (Q7)

**Each CDP environment gets its own app registration.** Dev and test each have their own registration in `defradev`, and perf-test gets one when it needs it. Local development reuses dev's registration, with localhost redirect URLs and a short-lived client secret added to it.

- **Why one each:** a change or mistake on one registration cannot break another environment. Each environment has its own client ID, owners, app role assignments and federated credential, and the names follow CDP's `<service>-<env>` pattern.
- **The trade-off:** more ServiceNow requests, and the test app role and test group assignment (Q8) have to be set up on each registration.
- **Not Re-Ex's registration:** the existing `defradev` registration `epr-frontend` (7f81293c…) belongs to Re-Ex, so the proof of concept gets its own.
- **The `Defra` tenant** gives ext-test and prod a registration each later, through change requests that take weeks. Production then has its own client ID, app roles, owners and users, and a change made for testing cannot break it.

| Environment | Tenant     | Registration                                    | When                                        |
| ----------- | ---------- | ----------------------------------------------- | ------------------------------------------- |
| Local       | `defradev` | Dev's registration                              | Now                                         |
| dev         | `defradev` | `cdp-epr-regulator-login-poc-frontend-defradev` | Now, RITM1491038                            |
| test        | `defradev` | `cdp-<service>-test`                            | Next, one ServiceNow request                |
| perf-test   | `defradev` | `cdp-<service>-perf-test`                       | When needed                                 |
| ext-test    | `Defra`    | `cdp-<service>-ext-test`                        | Later, by change request; confirm with CCOE |
| prod        | `Defra`    | `cdp-<service>-prod`                            | Later, by change request; confirm with CCOE |

Each registration has its own client ID, so `ENTRA_ID_CLIENT_ID`, `ENTRA_ID_AUTHORITY` and `ENTRA_ID_API_SCOPE` in CDP app config differ by environment.

## Authorisation: app roles and AD groups (Q8)

Sign-in proves who the regulator is. Authorisation decides what they may do. This design gives people an Entra ID app role through a `defradev` AD security group, and the frontend reads the role at sign-in.

### How a role reaches the service

1. **The app registration defines an app role.** Dev's registration, `cdp-epr-regulator-login-poc-frontend-defradev`, has the roles `Platform.Demo.User` and `Platform.Demo.Admin`.
2. **An AD group is assigned to each role.** The `defradev` group `AAG-Users-EPR-PlatformEngineers` has `Platform.Demo.User`; `AAG-Users-EPR-Delivery` has `Platform.Demo.Admin` (assigned by CCOE, December 2026).
3. **Members of the group get the role.** When they sign in, Entra ID puts it in the `roles` claim of the access token. The access token carries roles only because the frontend asks for its own API scope (`ENTRA_ID_API_SCOPE`).
4. **The frontend reads the roles once, at sign-in,** and keeps them in the server-side session with the other claims.

### What the proof of concept does with roles

- **It checks the roles on every page that needs sign-in.** A user without a role the page accepts gets a 403 page, "You do not have access" (demoed with the single `Platform.Demo.User` role). Emptying `ENTRA_ID_REQUIRED_ROLE` or `ENTRA_ID_ADMIN_ROLE` takes that role out of the check; emptying both turns the check off.
- **Each role has its own page.** `/user` and pages under it need `Platform.Demo.User` (`ENTRA_ID_REQUIRED_ROLE`), `/admin` and pages under it need `Platform.Demo.Admin` (`ENTRA_ID_ADMIN_ROLE`), and `/claims` and any other signed-in page open to either role. A user with one role gets a 403 on the other role's page; the navigation shows only the links the user can open. One list in `src/server/common/pages.js` says which roles each page needs, and both the access guard and the navigation read it.
- **A user outside the group can still sign in,** but sees only the open pages, because **Assignment required** is not turned on for the app. Turning it on blocks them at sign-in instead.
- **Removing someone from the group takes effect at their next sign-in.** The role is read once and kept in the session, so someone already signed in keeps it until they sign out or the session ends (at most 8 hours after sign-in by default).

### Who manages the group, and how long it takes

- **Our team owns `AAG-Users-EPR-PlatformEngineers`,** so we add and remove testers ourselves, without a request. All platform engineers are in it, and we use our own `defradev` accounts; there are no separate test users.
- **For a group we do not own,** adding or removing members or owners is a ServiceNow request: the `Entra ID Groups` form, requirement "AzureAD Group Member/Owner Change". The justification names the tenancy (`DefraDev`), the existing group and who to add or remove. One request can cover several users or groups. It goes to M365 Platform Admin in CCOE and takes about a day, from our experience. See the Confluence page "ServiceNow - Add Defra or DefraDev account to an Entra group (Example: PayCal)".
- **Each new registration needs the same set-up:** the app role through the app roles request (`03`), and the group assigned to it. Test's registration will need this too (Q7).

Production access in the `Defra` tenant works the same way through Defra IT and MyPortal. Who gets access in production, and how it is removed, belongs to AMCR-540 Q5 and AMCR-541.

## Regulator roles and nations (ELSP-526)

The ELSP-526 spike asked how a regulator's nation and level (Basic or Admin) reach the service. **Both are Entra ID app roles, and nothing else is used.** People join Entra security groups, each group carries app roles, and one person can be in several groups. A person acts for one nation only, so roles for two nations are an error. The proof of concept shows the mechanism with its two test roles (PR #16, merged); the real role names belong to AMCR-571.

```mermaid
flowchart LR
    P["People"] -- "many to many" --> G["Entra security groups"]
    G -- "many to many" --> R["App roles<br/>nation and level"]
    R --> T["roles claim<br/>in the access token"]
    T --> S[("Session<br/>read once at sign-in")]
    S --> AG{"Access guard<br/>on every request"}
    AG -- "holds a role the page needs" --> PG["Page"]
    AG -- "no matching role" --> F["403 naming the roles"]
```

### The spike questions at a glance

These are ELSP-526's nine questions, not AMCR-662's.

| #   | Question                                              | Answer                                                                                                                                             | Who      |
| --- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Q1  | How do we decide what a signed-in regulator can do?   | Each page lists the roles that may open it, and the access guard checks the `roles` claim on every request                                         | Done     |
| Q2  | What does the decision draw on?                       | Entra groups and app roles only. No `ServiceRoleId`, `NationId` or `GetRegulatorNationId`: Manage Account will not hold regulator users (AMCR-553) | Done     |
| Q3  | Where is it enforced?                                 | The frontend only, for this spike. Backend checks are a follow-on                                                                                  | Done     |
| Q4  | Proof of concept                                      | PR #16: `/user` needs one role, `/admin` the other, `/claims` either                                                                               | Done     |
| Q5  | How do we know which nation a user acts for?          | A nation role, in the same `roles` claim as the level. Options A and B below; two nations is an error under both                                   | AMCR-571 |
| Q6  | How do we stop a user reaching another nation's data? | The app compares the record's nation with the user's nation role and gives a 403 when they differ. Not yet confirmed as a requirement              | App team |
| Q7  | No role, an unrecognised role, or conflicting roles?  | The app refuses anything unexpected; see the table below                                                                                           | App team |
| Q8  | How quickly does removing a role take effect?         | At the next sign-in. Someone already signed in keeps it until their session ends: at most 8 hours by default                                       | Done     |
| Q9  | What does Admin allow beyond allocating cases?        | For the app team to decide. Any Admin-only page lists the Admin role, as `/admin` does                                                             | App team |

**We read app roles, not the `groups` claim.** Roles have readable names, and Entra ID leaves the `groups` claim out of the token once a user is in more than 200 groups.

**Enforcement is in the frontend for now (Q3).** The check runs on the server before any page handler, so hiding a link is never the only protection. ADR-155 and Re-Ex ADR 0046 both enforce in the backend too. A CDP backend must validate the token itself, because CDP has no `X-MS-CLIENT-PRINCIPAL` header. Until then a frontend check is a filter, not a boundary: a direct call to the backend skips it.

### Nation as a role: options A and B (Q5)

Today's `NationId` maps one to one onto a nation role. The names below are examples; AMCR-571 sets the real ones.

| Today (`NationId`) | Regulator               | Option A role          | Option B nation role |
| ------------------ | ----------------------- | ---------------------- | -------------------- |
| 1                  | EA (England)            | `Regulator.EA.Admin`   | `Nation.EA`          |
| 2                  | NIEA (Northern Ireland) | `Regulator.NIEA.Admin` | `Nation.NIEA`        |
| 3                  | SEPA (Scotland)         | `Regulator.SEPA.Admin` | `Nation.SEPA`        |
| 4                  | NRW (Wales)             | `Regulator.NRW.Admin`  | `Nation.NRW`         |

There are two ways to set up the groups. Both reach the app as one flat list in the `roles` claim.

- **Option A: one combined role per group.** An EA Admins group carries `Regulator.EA.Admin`.
- **Option B: a nation role plus a level role.** An EA Admins group carries `Nation.EA` and `Regulator.Admin`.

```mermaid
flowchart LR
    subgraph A["Option A: combined role"]
        direction LR
        PA["EA user"] --> GA1["EA Basic group"] --> RA1["Regulator.EA.Basic"]
        PA --> GA2["EA Admins group"] --> RA2["Regulator.EA.Admin"]
    end
    subgraph B["Option B: nation role plus level role"]
        direction LR
        PB["EA user"] --> GB1["EA Basic group"] --> RB1["Nation.EA<br/>Regulator.Basic"]
        PB --> GB2["EA Admins group"] --> RB2["Nation.EA<br/>Regulator.Admin"]
    end
```

|                            | A: combined role           | B: nation role + level role |
| -------------------------- | -------------------------- | --------------------------- |
| Roles per registration     | 8                          | 6                           |
| Role assignments per group | 1                          | 2                           |
| An Admin-only page checks  | 4 roles, or reads the name | 1 role                      |
| Roles for two nations      | Error                      | Error                       |

Both are safe, so AMCR-571 can pick either.

**Two nations is an error under both options.** Entra ID will not stop someone joining a second nation's group. The app counts the nations in the `roles` claim and, if there is more than one, shows an error page naming the roles, so the service desk can fix the groups. Today the same case makes `GetRegulatorNationId` return a 500.

**Considered, not taken:**

| Option                              | How                                                   | Why not                                                                               |
| ----------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| C: separate nation and level groups | An EA group plus an Admins group, one role each       | Two memberships to keep in step; one without the other is a new invalid case          |
| D: nation as a user attribute       | A single-valued attribute sent through claims mapping | Non-standard CCOE work and upkeep; creating and managing groups is a standard request |

### Unexpected roles (Q7)

The default is to refuse anything unexpected, as Re-Ex and `epr-live-service-function-app` do.

| Case              | Proof of concept               | Real service                                                                   |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| No role           | 403 naming the role            | The same; with **Assignment required** on, blocked on Microsoft's page instead |
| Unrecognised role | Ignored, so treated as no role | The same                                                                       |
| Basic and Admin   | Opens both pages               | App team decides                                                               |
| Two nations       | Not tested (no nation roles)   | Error page naming the roles, under option A or B                               |

Exceptions are role rules in the app, for example "any nation may read compliance schemes" from the Manage Account contract.

### Removing a role (Q8)

A removed role stops working at the next token Entra ID issues. Someone already signed in keeps it until their session ends.

**In Entra ID:**

- Roles are set when a token is issued; group changes reach new tokens within minutes.
- An access token already issued keeps its roles until it expires, after 60 to 90 minutes.
- Only direct members of a group get its app roles; nested groups do not pass them on.
- Revoking someone's sessions or disabling their account blocks their next sign-in, not a session the service already holds.

**In the service:**

- Roles are read once at sign-in, and no refresh token is kept.
- The session ends after inactivity, at `SESSION_MAX_AGE` (8 hours by default), or at sign-out (see Sign-out and session expiry).
- Microsoft then signs the user back in, usually without a prompt, and the new token has the current roles.
- With **Assignment required** on, a user who is in none of the groups is stopped on Microsoft's page.

| To make it faster                     | Longest delay      | Cost                                              |
| ------------------------------------- | ------------------ | ------------------------------------------------- |
| Leave it as it is                     | 8 hours            | None                                              |
| A shorter maximum session             | For example 1 hour | More silent sign-ins; can lose unsaved form input |
| Re-check roles with the refresh token | The interval       | The refresh token stored in Redis; more code      |

Leave it as it is for routine changes. Go faster only if leavers must lose access within 8 hours.

### Granting access: entitlement management

Entitlement management, part of Entra ID Governance, can control who joins the groups: someone requests access, it is approved, they become a member, and the membership expires or is reviewed. The token and the app do not change, and it works with option A or B.

| Feature                                             | Helps with                                                      |
| --------------------------------------------------- | --------------------------------------------------------------- |
| An access package per group, requested in My Access | No ServiceNow ticket for each person                            |
| Approval stages, such as an approver per nation     | Defra-side approval (AMCR-559)                                  |
| Incompatible access packages and groups             | Blocks a second nation when it is requested (Q7)                |
| Expiry and access reviews                           | Leavers and movers lose access (Q8)                             |
| Connected organisations                             | Guests from other tenants, if devolved regulators use their own |

Its limits:

- People added to a group directly skip the incompatible check, so the app must still refuse two nations.
- Removal still takes effect at the next sign-in (Q8).
- It needs Entra ID P2 or Entra ID Governance licences: to confirm with CCOE.
- CCOE must create the catalog, or delegate it to us. The groups must be cloud groups, not synced from on-premises AD. If this is not a standard request, it has the same drawback as option D.

Ask CCOE whether it is a standard service. If not, plain group management through ServiceNow works, with no change to the app.

## Signing in without the real Entra ID (ELSP-530)

The ELSP-530 spike answered how developers and automated tests sign in without the real Entra ID. The answer, confirmed by running a full offline sign-in end to end on 2026-12-29: **automated tests keep faking Entra at the `fetch` level; developers who cannot reach `defradev` run `epr-re-ex-entra-stub` as a local IdP; no new library is adopted.**

### The four questions

| #   | Question                                                                     | Answer                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Do developers and automated tests need to sign in without the real Entra ID? | Automated tests: yes, and they already do it without any stub server — both PoC services fake Entra at the `fetch` level and forge JWTs. Developers: partly. AMCR-662 decided dev uses real `defradev`; the stub stays for local work where a developer cannot reach `defradev` (MFA, network).                                                                                                          |
| Q2  | Which existing options could we use?                                         | Four candidates; two are real: `epr-re-ex-entra-stub` (a full OIDC IdP mock whose users carry roles) and fetch-stubbing in tests (already in use). `@defra/hapi-auth-oidc`'s MockProvider is client-credential only — it does not mock user sign-in. `@defra/hapi-oidc-auth` has a full mock mode, but it is the library AMCR-662 decided not to build on. CDP's portal stub serves the CDP portal only. |
| Q3  | Recommendation                                                               | Keep fetch-stub tests as the automated-test mechanism; use `epr-re-ex-entra-stub` for offline local dev; adopt no new library. Reasons: the tests already work without a stub server and can inject any `roles` claim; the stub gives developers a full IdP locally with role-carrying users; switching libraries would reverse the AMCR-662 decision.                                                   |
| Q4  | How does a test user get a role?                                             | In tests: the fake-JWT helpers build the `roles` claim directly, so any role can be injected. Against the stub: each stub user in `users.js` carries a `roles` array, signed by the stub's token signer. Against real `defradev`: the app role is assigned through an AD group (ELSP-525).                                                                                                               |

### The role mismatch (confirmed live)

The stub's users carry the Re-Ex role vocabulary (`EPR.Regulator`, `EPR.Customer`, `Waste.Regulator.Standard`); the proof of concept gates pages on `Platform.Demo.User` and `Platform.Demo.Admin`. With the PoC's default role env, a stub user got a 403 on `/claims` — the mismatch is real, not theoretical. It is solved with env only, no code change: the offline recipe sets `ENTRA_ID_REQUIRED_ROLE=EPR.Regulator` and `ENTRA_ID_ADMIN_ROLE=Waste.Regulator.Standard`, so the stub's own roles satisfy the app's role check (verified live: `ea@test.gov.uk` 200 on `/claims` and `/user`, 403 on `/admin`; `standard.regulator@test.gov.uk` 200 on `/claims` and `/admin`; `customer@test.gov.uk` 403 on all three). Aligning the vocabularies in the stub source is optional follow-on work; a JSON file of users and roles loadable locally was suggested for it (Tom, 2026-12-29; see FO-4).

### What blocked the offline sign-in, and what fixed it

Four things blocked a full offline sign-in. All four were fixed in a prototype and the flow then ran end to end: six hops clean, `/claims` returned 200 and rendered the signed-in user; sign-out then returned to `/signed-out` and the stub showed the login form again.

| #   | Blocker                | What happened                                                                                                                                                                                                                     | Fix (prototype)                                                                                                                                                                                                                                                                                                                                                          |
| --- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| B1  | Discovery path         | The PoC requests `${authority}/v2.0/.well-known/openid-configuration` (`src/server/plugins/entra-auth.js`), but the stub served discovery only at `/.well-known/openid-configuration`, so the PoC got a 404.                      | The stub gained a second discovery route at the `/v2.0/...` path (`authorize.js` + `server.js`). The PoC builds the discovery URL from the authority and always adds `/v2.0/`; the other services (`epr-backend`, `epr-frontend`, `epr-re-ex-admin-frontend`) take the whole discovery URL from env, so they can use the stub's root path — the stub is not the outlier. |
| B2  | HTTPS enforcement      | oauth4webapi's `checkProtocol` throws on an `http://` discovery URL, and the PoC passed no `execute`/`useHttp` option, so a local `http://localhost:3010` authority was rejected.                                                 | The PoC passes `useHttp: !isProduction && authority.startsWith('http://')` — the HTTPS check stays on in production and is relaxed only for a local http IdP outside production.                                                                                                                                                                                         |
| B3  | redirect_uri allowlist | The stub's `clients.js` only allowed `${callbackBaseUrl}/auth/callback` and `${callbackEprUrl}/auth/callback/entra`, not the PoC's `/signin-oidc` redirect URI, so `/authorize` rejected the request.                             | The stub's allowlist gained `${callbackEprUrl}/signin-oidc`. The allowlist is hardcoded in source, so this needs a stub change (follow-on).                                                                                                                                                                                                                              |
| B4  | Sign-out route         | The PoC's sign-out redirects to `${authority}/oauth2/v2.0/logout`, but the stub only had `/{clientId}/logout`, so sign-out got a 404 and the stub session survived — a developer could not switch users without clearing cookies. | The stub gained a `logoutGetV2` route at `/oauth2/v2.0/logout` (no `clientId` parameter; the handler checks the redirect URI without it) and added `${callbackEprUrl}/signed-out` to `postLogoutRedirectURIs`. Live-verified 2026-12-30: sign in → `/logout` 302 → stub logout → `/signed-out` 200 → stub `/authorize` shows the login form again.                       |

Not blockers, verified by reading the library code and running the flow: issuer validation (openid-client checks the ID-token `iss` against the discovery document's issuer, and the stub is self-consistent; the PoC's discovery URI contains `/.well-known/`, so `resolve=false` and the issuer-vs-URL check is skipped); PKCE (the stub's check is lenient — no challenge passes); client authentication (openid-client uses ClientSecretPost when the secret is a string, which the stub's token route reads from the request payload).

### Offline local dev recipe

To sign in to the proof of concept against the stub with no real Entra ID:

1. Run the stub (`epr-re-ex-entra-stub`) on port 3010 (its default).
2. Point the PoC at it with these env vars (`.env`, gitignored):

```
APP_BASE_URL=http://localhost:3000
PORT=3000
ENTRA_ID_AUTHORITY=http://localhost:3010
ENTRA_ID_CLIENT_ID=clientId
ENTRA_ID_CLIENT_SECRET=test
ENTRA_ID_API_SCOPE=api://clientId/.default
ENTRA_ID_CREDENTIAL_TYPE=secret
ENTRA_ID_REQUIRED_ROLE=EPR.Regulator
ENTRA_ID_ADMIN_ROLE=Waste.Regulator.Standard
```

3. The four prototype fixes above must be present (stub: discovery path + redirect allowlist + sign-out route; PoC: conditional `useHttp`).
4. Start the PoC with `npm run dev` and open `http://localhost:3000`. Do not use `npm start` or Docker Compose: both set `NODE_ENV=production`, which blocks an `http://` authority.
5. Sign in as a stub user (password `pass`). The recipe points the two role vars at the stub's own roles, so the role check works against the stub: `ea@test.gov.uk` (role `EPR.Regulator`) opens `/claims` and `/user` but gets 403 on `/admin`; `standard.regulator@test.gov.uk` (role `Waste.Regulator.Standard`) opens `/claims` and `/admin`; `customer@test.gov.uk` (role `EPR.Customer`) gets 403 on all three.

## Design document and demo (Q9 and Q10)

- **Q9, the living design document:** done — this document lives on Confluence (page 6649251306), so both teams can edit it and it outlives the proof-of-concept service. A Markdown copy is in the proof-of-concept repo under `hld/` on `main`. Still to do: link it from AMCR-498. Each later ticket (AMCR-540, AMCR-594, AMCR-541) should update it.
- **Q10, demo and agreement:** done — the design was shown to our team on 27 November (as ELSP-508) and to the regulator team the same week, and both were happy with it (Kevin Rogers, AMCR-662, 2026-12-01). The regulator team's questions are now tickets: session timeout and warning (ELSP-522), who signs in to ext-test and which tenant (ELSP-523), and a guide to adding our sign-in to an application (AMCR-542 Q9).

## Open points

Sign-in is confirmed working against `defradev` locally and on CDP dev. CDP test has not been tested yet. These points still need settling before AMCR-544 builds on it.

- [x] Sign in against `defradev` locally and on CDP dev. On dev this also proves Entra ID accepts the AWS STS token.
- [ ] Run a real sign-in on CDP test, once test's own registration is in place.
- [ ] Agree the app registration names with CCOE, and which request type creates a new registration in `defradev`.
- [ ] Name the backend API scope, if the frontend will call a backend, and make sure the backend accepts Entra ID access tokens.
- [ ] Keep the `/claims` debug page out of production, because it shows personal data. It blurs personal claim values by default (`CLAIMS_BLUR`), for demos.
- [x] Find out who manages `defradev` groups and app roles: our team owns the group; otherwise a ServiceNow request to CCOE, about a day (Q8).
- [x] Decide how roles and nations reach the service: Entra ID app roles through groups, checked in the frontend (ELSP-526).
- [ ] Decide whether to turn on **Assignment required**.
- [ ] Agree the nation and level role names, option A or B (AMCR-571).
- [ ] Create the regulator groups in the `Defra` tenant, with Defra-side approval (CCOE, AMCR-559).
- [ ] Ask CCOE whether entitlement management is a standard service: licences, catalog and delegation.
- [ ] Build nation scoping, the compliance-scheme exception and the two-nations error page (app team, ELSP-526 Q6 and Q7).
- [ ] Decide what Admin allows beyond allocating cases (app team, ELSP-526 Q9).
- [ ] Confirm that up to 8 hours is fast enough for a removed role to take effect (ELSP-526 Q8).
- [ ] Add token and role checks in the backend (backend team, ELSP-526 Q3).
- [ ] Link the Confluence page (6649251306) from AMCR-498 (Q9; the move to Confluence is done).
- [x] Demo the design to the wider team and record the agreement on AMCR-662 (Q10; shown 27 November as ELSP-508, Kevin Rogers 2026-12-01).
- [ ] Raise and link follow-on tickets (AMCR-662 AC3), for example the remaining registration requests, test users and the Confluence move.
- [x] Align the `epr-re-ex-entra-stub` stub-user roles with the PoC app roles — resolved with env, no code change: the offline recipe sets `ENTRA_ID_REQUIRED_ROLE=EPR.Regulator` / `ENTRA_ID_ADMIN_ROLE=Waste.Regulator.Standard`, so the stub's own roles satisfy the app's role check (ELSP-530). Aligning the vocabularies in the stub source is optional (FO-4, JSON users/roles file).
- [x] Serve the stub's OIDC discovery at the `/v2.0/.well-known/openid-configuration` path the PoC requests, allow the PoC's redirect URIs and add the sign-out route (ELSP-530, [epr-re-ex-entra-stub PR 370](https://github.com/DEFRA/epr-re-ex-entra-stub/pull/370)).
- [ ] Make the stub's redirect_uri allowlist configurable, so a new service does not need a stub source change (ELSP-530, FO-2).
- [ ] Decide the supported way for an EPR service to sign in against a local http IdP (`useHttp`) (ELSP-530).
- [ ] Decide whether to wire the Entra stub into CI for end-to-end role tests (ELSP-530).

## Setting up the app registration

Once the service exists in CDP, its URL and task role exist too. We then gather the values below and raise ServiceNow requests with CCOE. For the proof of concept that means one `defradev` registration for dev (also used locally), already requested as RITM1491038, and one for test (Q7). Each further environment repeats these steps; ext-test and prod in the `Defra` tenant come later, the same way.

### Steps

1. **Create the service in CDP and deploy it** to each environment. This gives it a URL, an ECS task role and an STS issuer.
2. **Collect the values** in the table below for each environment.
3. **Raise the new app registration request** (`00`). It is not a standard change, so check the catalogue item with CCOE first.
4. **Get the tenant ID and client ID back** from CCOE.
5. **Raise the standard changes** against the new registration: federated credentials (`01`), redirect URIs (`02`), the test app role (`03`) and API permissions and scope (`04`).
6. **Put the returned values into CDP app config** (`ENTRA_ID_AUTHORITY`, `ENTRA_ID_CLIENT_ID`, `ENTRA_ID_API_SCOPE`, `FEDERATED_CREDENTIALS_AUDIENCE`, `APP_BASE_URL`), add `SESSION_COOKIE_PASSWORD` as a CDP secret, and redeploy.
7. **Test a real sign-in** locally, then on CDP dev and test.

Nothing is needed from the CDP platform team: outbound identity federation, `sts:GetWebIdentityToken` and the proxy allow-list are already set up globally.

### Values to give CCOE

| Request                           | Value                                                        | Example                                                                                                                                             | Where to get it                                                                                                               |
| --------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `00` new registration             | Registration name                                            | `cdp-<service>-test`                                                                                                                                | Our decision, one per environment, following CDP's `<service>-<env>` pattern; confirm with CCOE                               |
| `00` new registration             | Tenant                                                       | `defradev` (6f504113-6b64-43f2-ade9-242e05780007) for dev, test and perf-test; `Defra` (770a2450-0227-4c62-90c7-4e38537f1102) for ext-test and prod | The environment-to-tenant mapping (AMCR-592)                                                                                  |
| `00` new registration             | Account type and platform                                    | Single tenant, Web                                                                                                                                  | Fixed                                                                                                                         |
| `00` new registration             | Access token version                                         | `requestedAccessTokenVersion: 2`                                                                                                                    | Fixed; Re-Ex found it is needed                                                                                               |
| `00` new registration             | Application ID URI                                           | `api://<client id>`, set under **Expose an API**                                                                                                    | Fixed; CCOE fills in the client ID                                                                                            |
| `00` new registration             | Client secret                                                | None on CDP; one short-expiry secret on dev's registration for local development                                                                    | Our decision (Q3)                                                                                                             |
| `00` new registration             | Owners                                                       | Named people                                                                                                                                        | Our decision                                                                                                                  |
| `02` redirect URIs                | Sign-in redirect URL                                         | `https://<service>.<env>.cdp-int.defra.cloud/signin-oidc`                                                                                           | The service URL on the CDP portal, plus the route in the code                                                                 |
| `02` redirect URIs                | Sign-out return URL                                          | `https://<service>.<env>.cdp-int.defra.cloud/signed-out`                                                                                            | As above                                                                                                                      |
| `02` redirect URIs                | Local URLs (dev's registration only)                         | `https://localhost:<port>/signin-oidc` and `/signed-out`                                                                                            | The app's local port: 3000 in the proof of concept, served over HTTPS by `npm run dev:https`                                  |
| `01` federated credential         | Issuer                                                       | `https://<id>.tokens.sts.global.api.aws`                                                                                                            | CDP, per AWS account; the proof of concept README says the service can read it as `CDP_JWT_ISSUER`                            |
| `01` federated credential         | Subject type                                                 | Explicit subject identifier                                                                                                                         | Fixed                                                                                                                         |
| `01` federated credential         | Subject value                                                | `arn:aws:iam::<account id>:role/<service name>`                                                                                                     | The service's ECS task role ARN, from CDP                                                                                     |
| `01` federated credential         | Audience                                                     | `epr-regulator-login-poc-frontend`                                                                                                                  | Our decision; must equal `FEDERATED_CREDENTIALS_AUDIENCE`                                                                     |
| `01` federated credential         | Credential name and description                              | `cdp-<service>-test`                                                                                                                                | Our decision, one per registration, named after its environment                                                               |
| `04` API permissions              | Microsoft Graph `User.Read` (delegated)                      |                                                                                                                                                     | Usually there by default on a new registration                                                                                |
| `04` API permissions              | Application ID URI, no custom scope                          | The app requests `api://<client id>/.default`; nothing needs adding under **Add a scope**                                                           | Needed so the access token is issued for the app's own API and carries `roles`. Without the Application ID URI, sign-in fails |
| `04` API permissions              | Backend API scopes                                           |                                                                                                                                                     | Only if the frontend calls a backend: ask the backend team                                                                    |
| `03` app roles                    | Test app role: value, display name, member type Users/Groups | `Platform.Demo.User` and `Platform.Demo.Admin` on dev's registration                                                                                | Our decision (Q8)                                                                                                             |
| `03` app roles                    | Group assigned to the role                                   | `AAG-Users-EPR-PlatformEngineers` (user role) and `AAG-Users-EPR-Delivery` (admin role), `defradev` groups                                          | `AAG-Users-EPR-PlatformEngineers` is ours; the admin role on `AAG-Users-EPR-Delivery` was assigned by CCOE (Q8)               |
| `03` app roles                    | Assignment required (enterprise application)                 | `Yes`, if users outside the test group should be blocked at sign-in                                                                                 | Our decision (Q8)                                                                                                             |
| Request type to confirm with CCOE | ID token optional claim                                      | `login_hint`, so sign-out skips Microsoft's "Pick an account" page                                                                                  | Our decision, optional                                                                                                        |

> The part of the issuer before `.tokens` is an ID, not the AWS account number. Ask CDP for the issuer itself rather than building it from the account ID.

### Values CCOE gives back

| Value                                 | Where it goes                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Tenant ID                             | `ENTRA_ID_AUTHORITY` = `https://login.microsoftonline.com/<tenant id>`, in CDP app config        |
| Client ID                             | `ENTRA_ID_CLIENT_ID`, and `ENTRA_ID_API_SCOPE` = `api://<client id>/.default`, in CDP app config |
| Local client secret (`defradev` only) | A developer's local `.env` file, never CDP                                                       |

The test app role (`03`) is there so test users can be given a role in the proof of concept (Q8). Who gets access in production, and how it is removed, is left to AMCR-540 Q5 and AMCR-541.
