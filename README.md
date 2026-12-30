# epr-regulator-login-poc-frontend

[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_epr-regulator-login-poc-frontend&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=DEFRA_epr-regulator-login-poc-frontend)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_epr-regulator-login-poc-frontend&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DEFRA_epr-regulator-login-poc-frontend)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DEFRA_epr-regulator-login-poc-frontend&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DEFRA_epr-regulator-login-poc-frontend)

Core delivery platform Node.js Frontend Template.

- [Requirements](#requirements)
  - [Node.js](#nodejs)
- [Server-side Caching](#server-side-caching)
- [Redis](#redis)
- [Local Development](#local-development)
  - [Setup](#setup)
  - [Development](#development)
  - [Production](#production)
  - [Npm scripts](#npm-scripts)
  - [Update dependencies](#update-dependencies)
  - [Formatting](#formatting)
    - [Windows prettier issue](#windows-prettier-issue)
- [Docker](#docker)
  - [Development image](#development-image)
  - [Production image](#production-image)
  - [Docker Compose](#docker-compose)
  - [Dependabot](#dependabot)
  - [SonarCloud](#sonarcloud)
- [Licence](#licence)
  - [About the licence](#about-the-licence)

## Requirements

### Node.js

Please install Node Version Manager [nvm](https://github.com/creationix/nvm)

To use the correct version of Node.js for this application, via nvm:

```bash
cd epr-regulator-login-poc-frontend
nvm use
```

## Server-side Caching

We use Catbox for server-side caching. By default the service will use CatboxRedis when deployed and CatboxMemory for
local development.
You can override the default behaviour by setting the `SESSION_CACHE_ENGINE` environment variable to either `redis` or
`memory`.

Please note: CatboxMemory (`memory`) is _not_ suitable for production use! The cache will not be shared between each
instance of the service and it will not persist between restarts.

## Redis

Redis is an in-memory key-value store. Every instance of a service has access to the same Redis key-value store similar
to how services might have a database (or MongoDB). All frontend services are given access to a namespaced prefixed that
matches the service name. e.g. `my-service` will have access to everything in Redis that is prefixed with `my-service`.

If your service does not require a session cache to be shared between instances or if you don't require Redis, you can
disable setting `SESSION_CACHE_ENGINE=false` or changing the default value in `src/config/index.js`.

## Proxy

We are using forward-proxy which is set up by default. Services are automatically configured with the proxy environment variables when deployed.

Node.js 24 uses these variables to route outbound HTTP(S) requests through the proxy:

NODE_USE_ENV_PROXY=1
HTTPS_PROXY=...
NO_PROXY=...

No additional proxy configuration is required in the service.

## Local Development

### Setup

Install application dependencies:

```bash
npm install
```

### Git hooks

Install git hooks (optional)

```bash
npm run git:hooks
```

### Development

To run the application in `development` mode run:

```bash
npm run dev
```

#### Development over HTTPS (local sign-in)

The Entra ID app registration only has `https://localhost:3000` redirect URIs, and the app itself only serves HTTP. To sign in locally run:

```bash
export ENTRA_ID_CLIENT_SECRET='<secret>'
npm run dev:https
```

This starts the app on port 3001 and an HTTPS proxy on port 3000 (`scripts/dev-https.mjs`), then open `https://localhost:3000` and accept the self-signed certificate warning. It creates the certificate on first run in `node_modules/.cache/local-https` and needs `openssl`. It sets `PORT` and `APP_BASE_URL` for the run. For local use only, CDP does not use it. Also set `ENTRA_ID_CREDENTIAL_TYPE=secret`, `ENTRA_ID_AUTHORITY`, `ENTRA_ID_CLIENT_ID` and `ENTRA_ID_API_SCOPE` in `.env` (see the Entra ID section below).

### Production

To mimic the application running in `production` mode locally run:

```bash
npm start
```

### Npm scripts

All available Npm scripts can be seen in [package.json](./package.json)
To view them in your command line run:

```bash
npm run
```

### Update dependencies

To update dependencies use [npm-check-updates](https://github.com/raineorshine/npm-check-updates):

> The following script is a good start. Check out all the options on
> the [npm-check-updates](https://github.com/raineorshine/npm-check-updates)

```bash
ncu --interactive --format group
```

### Formatting

#### Windows prettier issue

If you are having issues with formatting of line breaks on Windows update your global git config by running:

```bash
git config --global core.autocrlf false
```

## Docker

### Development image

> [!TIP]
> For Apple Silicon users, you may need to add `--platform linux/amd64` to the `docker run` command to ensure
> compatibility fEx: `docker build --platform=linux/arm64 --no-cache --tag epr-regulator-login-poc-frontend`

Build:

```bash
docker build --target development --no-cache --tag epr-regulator-login-poc-frontend:development .
```

Run:

```bash
docker run -p 3000:3000 epr-regulator-login-poc-frontend:development
```

### Production image

Build:

```bash
docker build --no-cache --tag epr-regulator-login-poc-frontend .
```

Run:

```bash
docker run -p 3000:3000 epr-regulator-login-poc-frontend
```

### Docker Compose

A local environment with:

- Floci (replacing Localstack) for AWS services (S3, SQS)
- Redis
- MongoDB
- This service.
- A commented out backend example.

```bash
docker compose up --build -d
```

### Dependabot

We have added an example dependabot configuration file to the repository. You can enable it by renaming
the [.github/example.dependabot.yml](.github/example.dependabot.yml) to `.github/dependabot.yml`

### SonarCloud

Instructions for setting up SonarCloud can be found in [sonar-project.properties](./sonar-project.properties).

## Licence

THIS INFORMATION IS LICENSED UNDER THE CONDITIONS OF THE OPEN GOVERNMENT LICENCE found at:

<http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3>

The following attribution statement MUST be cited in your products and applications when using this information.

> Contains public sector information licensed under the Open Government license v3

### About the licence

The Open Government Licence (OGL) was developed by the Controller of Her Majesty's Stationery Office (HMSO) to enable
information providers in the public sector to license the use and re-use of their information under a common open
licence.

It is designed to encourage use and re-use of information freely and flexibly, with only a few conditions.

## Entra ID sign-in proof of concept (ELSP-486 / AMCR-540)

Sign in with Microsoft Entra ID, then `/claims` lists the claims held about the signed-in user (ID token claims, access token claims and app roles). Nothing else: no backend calls, no account lookup. Two app roles give different pages: `/user` needs the user role (`ENTRA_ID_REQUIRED_ROLE`), `/admin` needs the admin role (`ENTRA_ID_ADMIN_ROLE`), and every other route that is not on the public list, `/claims` included, needs either role. Pages, menu links and roles are listed once in `src/server/common/pages.js`: `auth: false` makes a page public, `roles` lists the roles that open it (`user`, `admin`; empty means any signed-in user), and `menu: true` puts it in the navigation for users who can open it. `children: true` (on `/user` and `/admin`) gives pages under it the same roles; any other page not listed needs either role, so a page added later is protected by default. `src/server/plugins/access-guard.js` (an `onPreHandler` hook) and the navigation both read that list. The session holds the claims for display and the ID token (server-side only, used as `id_token_hint` on sign out), and the `login_hint` claim used as `logout_hint`; the access and refresh tokens are not kept.

| Path                                            | Auth                               | What                                                                                |
| ----------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| `/`                                             | open                               | sign-in button                                                                      |
| `/about`, `/cookies`, `/health`, `/favicon.ico` | open                               | public pages                                                                        |
| `/admin` and pages under it                     | signed in, with the admin app role | shows your roles; 403 page naming `ENTRA_ID_ADMIN_ROLE` if it is missing            |
| `/claims`                                       | signed in, with either app role    | claims and roles; 403 page naming both roles if neither is held                     |
| `/user` and pages under it                      | signed in, with the user app role  | shows your roles; 403 page naming `ENTRA_ID_REQUIRED_ROLE` if it is missing         |
| `/signin-oidc`, `/logout`, `/signed-out`        | -                                  | sign-in start/callback, Entra sign-out, return page                                 |
| `/session/extend`                               | signed in (no role needed)         | POST keep-alive and "Stay signed in": renews the session                            |
| `/session-expired`                              | open                               | ends a session that has run out, or returns to `/claims?resume=1` if it was renewed |

| Variable                                  | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_BASE_URL`                            | public URL; redirect URI is `<base>/signin-oidc`, post-logout `<base>/signed-out`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ENTRA_ID_AUTHORITY`                      | `https://login.microsoftonline.com/<tenant id>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ENTRA_ID_CLIENT_ID`                      | app registration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `CLAIMS_BLUR`                             | `true` (default) blurs personal and identifying claim values on `/claims` for demos; set `false` to show them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ENTRA_ID_REQUIRED_ROLE`                  | user app role (default `Platform.Demo.User`, held by `AAG-Users-EPR-PlatformEngineers`), needed for `/user` and pages under it; either this or `ENTRA_ID_ADMIN_ROLE` opens `/claims` and any other page without its own role. Empty takes it out of the check, so `/user` opens to every signed-in user and `/claims` then needs the admin role. To turn the role check off, empty both. Without the role a signed-in user gets a 403 page that names it. Roles are read at sign in, so a removed role applies after the session ends or the user signs out. A user who stays active keeps the roles they signed in with until `SESSION_MAX_AGE` is reached |
| `ENTRA_ID_ADMIN_ROLE`                     | admin app role (default `Platform.Demo.Admin`, held by `AAG-Users-EPR-Delivery`), needed for `/admin` and pages under it; it also opens `/claims`. Empty takes it out of the check, so `/admin` opens to every signed-in user and `/claims` then needs the user role. To turn the role check off, empty both. The navigation shows only the links the user can open                                                                                                                                                                                                                                                                                         |
| `ENTRA_ID_API_SCOPE`                      | `api://<client id>/.default`; the roles section and the access token claims are read from the access token (both `ENTRA_ID_REQUIRED_ROLE` and `ENTRA_ID_ADMIN_ROLE` need it), which needs this scope. Required if either role is set, otherwise no roles arrive and every page that needs a role gives a 403                                                                                                                                                                                                                                                                                                                                                |
| `ENTRA_ID_CREDENTIAL_TYPE`                | `federated` (default, CDP) or `secret` (local only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `FEDERATED_CREDENTIALS_AUDIENCE`          | audience of the federated credential (default `epr-regulator-login-poc-frontend`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ENTRA_ID_CLIENT_SECRET`                  | local only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `SESSION_CACHE_TTL`, `SESSION_COOKIE_TTL` | how long the session lasts **without activity**, in **milliseconds**; the shorter of the two is used (default 4 hours). Must be at least twice `SESSION_TIMEOUT_WARNING_WINDOW`, or the app refuses to start                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `SESSION_MAX_AGE`                         | longest a session can last from sign-in, however active the user is, in milliseconds (default `28800000`, 8 hours). Must be at least the session length                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `SESSION_TIMEOUT_WARNING_WINDOW`          | milliseconds the warning dialog counts down before the session ends (default `120000`, 2 minutes). The dialog appears this long before the end, so a 20 minute session warns after 18 minutes                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SESSION_COOKIE_PASSWORD`                 | 32+ chars. A CDP **secret** (portal, Secrets tab), never in cdp-app-config                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

Non-secret values go in `cdp-app-config/services/epr-regulator-login-poc-frontend/dev/epr-regulator-login-poc-frontend.env` (or `defaults.env` for all environments). Redeploy after changing config or secrets.

Needs on the Entra side: redirect URI, post-logout URI, optionally the `login_hint` ID token optional claim (without it Microsoft shows an account picker on sign out, see the HLD, Sign-out options), and on CDP a federated credential (issuer `CDP_JWT_ISSUER`, subject = the task role ARN, audience as above). `login.microsoftonline.com` and `.amazonaws.com` (STS) are on the CDP proxy default allow-list according to the CDP proxy docs. Whether the STS call really goes through the proxy is not confirmed until the app is deployed.

### Offline local development (ELSP-530)

You can sign in without the real Entra ID: run `epr-re-ex-entra-stub` as a local IdP (port 3010) and point this app at it. This needs four small source changes, documented in the HLD ("Signing in without the real Entra ID"): the stub serves discovery at the `/v2.0/...` path clients request, allows this app's `/signin-oidc` redirect URI, and serves the `/oauth2/v2.0/logout` sign-out route; this app passes `useHttp` when the authority is `http://`, because oauth4webapi enforces HTTPS on the discovery URL otherwise.

`.env` for offline local dev:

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

Start the app with `npm run dev` and open `http://localhost:3000`. Do not use `npm start` or Docker Compose for this: both set `NODE_ENV=production`, which blocks an `http://` authority.

The stub's client id is `clientId` and its users' password is `pass`. The stub's users carry the Re-Ex role vocabulary, not this app's `Platform.Demo.User` / `Platform.Demo.Admin`, so the recipe points the two role vars at the stub's own roles: `EPR.Regulator` (the user role) and `Waste.Regulator.Standard` (the admin role). With these, `ea@test.gov.uk` opens `/claims` and `/user` but gets 403 on `/admin`; `standard.regulator@test.gov.uk` opens `/claims` and `/admin`; `customer@test.gov.uk` (role `EPR.Customer`) gets 403 on all three (see the HLD section and the ELSP-530 follow-ups).

### Session timeout warning

Every signed-in page carries a dialog (`session-timeout-warning.njk`, `src/client/javascripts/session-timeout.js`). The session ends after `SESSION_CACHE_TTL` / `SESSION_COOKIE_TTL` without activity. Activity renews it in two ways: every request to a protected page renews it on the server (public pages such as `/about` do not), and while the user moves the mouse, types, scrolls or taps on a page, the browser sends `POST /session/extend` as a keep-alive (at most once per interval, at most once a minute). The browser opens the dialog `SESSION_TIMEOUT_WARNING_WINDOW` before the end and counts down. While the dialog is open, activity no longer renews the session: the user must choose "Stay signed in" (`POST /session/extend`), or "Sign out". At zero the browser goes to `/session-expired`, which ends the session (or sends the user back to `/claims?resume=1` if another tab renewed it; that visit does not renew the session, so idle tabs cannot keep each other alive, and the first real activity there does). `SESSION_MAX_AGE` caps the total length: near that cap the dialog says the session has reached its longest length and offers only sign-out. Every protected page and keep-alive writes the session, which is fine for a proof of concept but would need rate limiting at scale. Ending the session here does not end the Microsoft session, so signing in again can be silent.

### Login process

The app is the OIDC client (authorization code flow with PKCE, `@defra/hapi-auth-oidc`). On CDP it proves its identity to Entra ID with a federated credential (a short-lived AWS STS token) instead of a client secret. The session is server-side only. It holds the claims for display, the ID token and the `login_hint` claim (used as `logout_hint` on sign out); the access and refresh tokens are not kept.

```mermaid
sequenceDiagram
    autonumber
    actor User as User (browser)
    participant App as epr-regulator-login-poc-frontend
    participant Entra as Entra ID (login.microsoftonline.com)
    participant STS as AWS STS (CDP task role)

    User->>App: GET /claims
    App-->>User: 302 /signin-oidc (no session)
    User->>App: GET /signin-oidc
    App->>STS: GetWebIdentityToken (audience = FEDERATED_CREDENTIALS_AUDIENCE)
    STS-->>App: Signed web identity token (cached for a few minutes)
    App->>Entra: Fetch OIDC discovery document
    App-->>User: 302 to Entra authorize (client id, scope, PKCE challenge, state, nonce)
    User->>Entra: Sign in with a Defra account
    Entra-->>User: 302 /signin-oidc?code=...&state=...
    User->>App: GET /signin-oidc?code&state
    App->>App: Check state and PKCE verifier from the login cookie
    App->>Entra: Fetch OIDC discovery document again
    App->>Entra: POST token endpoint (code, PKCE verifier, client_assertion = the STS token, reused from the cache)
    Entra-->>App: ID token and access token
    App->>App: Validate ID token, read claims and roles (session keeps claims and the ID token only)
    App-->>User: 302 /claims (session cookie set)
    User->>App: GET /claims
    alt user holds the user or admin role
        App-->>User: 200 page listing the user's claims and roles
    else role missing
        App-->>User: 403 page naming both roles
    end

    Note over User,App: Sign out
    User->>App: GET /logout
    App->>App: Clear the session
    App-->>User: 302 Entra logout (logout_hint = login_hint claim, post_logout_redirect_uri = /signed-out)
    User->>Entra: GET logout
    Entra-->>User: 302 /signed-out
    User->>App: GET /signed-out
    App-->>User: 200 You have signed out
```

### Sign-out options

`/logout` always clears the app session and sends the browser to Entra ID, so the Microsoft session ends too. What the user sees at Microsoft depends on whether Entra ID knows which account to sign out.

**Option A: with the Microsoft account picker.** No hint is sent. If more than one account is signed in on the browser, Microsoft shows "Pick an account" and the user clicks once.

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

**Option B: without the account picker (this is what the app does).** At sign-in the app saves the `login_hint` claim, and at sign-out it sends it as `logout_hint`. Entra ID then signs out that account with no picker. If the claim is missing the app falls back to the UPN, which Entra ID ignores, so the picker is shown.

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

The code difference is the saved hint and one extra query parameter. The app registration difference is one setting:

| Setting                                                          | Option A | Option B                                                                   |
| ---------------------------------------------------------------- | -------- | -------------------------------------------------------------------------- |
| Redirect URLs (`/signin-oidc`, `/signed-out`)                    | Yes      | Yes                                                                        |
| Access token version 2, Application ID URI, federated credential | Yes      | Yes                                                                        |
| Optional claim `login_hint` on the ID token                      | Not set  | Set (Token configuration, Add optional claim, token type ID, `login_hint`) |

In the manifest the portal writes the claim under `optionalClaims`:

```json
"optionalClaims": {
  "idToken": [
    { "name": "login_hint", "essential": false, "source": null, "additionalProperties": [] }
  ]
}
```

No new API permissions are needed. Rolling back is removing the claim, after which sign-out shows the picker again. Tested on CDP dev: `id_token_hint` alone and the UPN as `logout_hint` still showed the picker; the `login_hint` claim as `logout_hint` did not. The app also still sends `id_token_hint`, which is not needed and is planned for removal. More in the HLD, "Sign-out options".

If the code exchange or the state check fails, the app shows a 401 "Sign in failed" page. If Entra cannot be reached when sign-in starts (discovery or STS fails), it shows a 503 "Sign in unavailable" page. If the Entra settings are missing, `/signin-oidc` shows a 503 "Sign in is not configured" page. The STS client may swallow an STS error, in which case the failure only shows at the token exchange as a 401. Locally (`ENTRA_ID_CREDENTIAL_TYPE=secret`) the STS steps are skipped and the token request sends `client_secret` instead of `client_assertion`.

## Browsers without JavaScript

Signed-in pages include a `<noscript>` meta refresh. It sends the browser to `/session-expired` once the session would have run out (the time left on the page, rounded up). Without JavaScript there is no warning and no keep-alive, but every page load still renews the session, so the refresh only fires after a full session with no page loads.
