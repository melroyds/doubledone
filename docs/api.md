# DoubleDone REST API

A small public REST API over your own DoubleDone tasks. It lives on the same Cloudflare Worker
as the app's AI backend and the [MCP server](mcp.md), at `https://api.doubledone.app`.

It is open to everybody with a DoubleDone account, so you can build a board, a widget or a script
of your own on it. It acts only as **you**. Every call carries a token that is yours, the Worker
verifies it, and the database's row-level security then scopes the call to exactly your rows. The
Worker holds no elevated database key, so nothing here can reach anyone else's data.

It is a create, read, update and delete surface with three read modes (search, look-ahead and
Today), repeat cadences, parts and linked steps. The repeat vocabulary, the cadence maths, the parts
rules and the step rows are the same code the [MCP server](mcp.md) uses, so a repeating task, one
tracked in parts, or a task broken into steps, made here, by an AI agent or in the app has the same
shape, and ticking the last step closes the big task whichever one ticks it. The AI that
*proposes* steps (Break it down) is on the MCP surface only. Writing steps you already have is
plain create and update, so it is here too.

| | |
|---|---|
| Base URL | `https://api.doubledone.app/api/v1` |
| Interactive docs (Swagger UI) | [`/api/v1/docs`](https://api.doubledone.app/api/v1/docs) |
| OpenAPI 3.1 spec | [`/api/v1/openapi.json`](https://api.doubledone.app/api/v1/openapi.json), `info.version` **1.5.0** |
| Auth | `Authorization: Bearer <token>` on every task call. [Sign your app in](#sign-your-app-in) for 30 days at a time, or copy a token for an hour |
| Format | JSON in, JSON out. Errors are `{ "error": "<plain message>" }` |
| CORS | Open to any origin (the token is the auth, not the origin) |
| Source | [`server/src/api.ts`](../server/src/api.ts), [`server/src/openapi.ts`](../server/src/openapi.ts), [`server/src/cadence.ts`](../server/src/cadence.ts) |

The docs page and the spec need no token. The task endpoints do.

---

## Auth: two ways to get a token

Every task call carries `Authorization: Bearer <token>`. There are two ways to get one, and both
act as you, on your tasks only.

| | Sign your app in | Copy my token |
|---|---|---|
| Good for | An app, a board or a script you use every day | Trying a call or two |
| How | The browser sign-in: your email, a 6-digit code, **Allow** | In the app: **Settings → AI → AI agent access (MCP) → Copy my token** |
| Lasts | 30 days from the sign-in. The app refreshes itself each hour | About an hour, then you copy a fresh one |
| Ends early | **Settings → AI → AI agent access (MCP) → Disconnect AI connectors**, on the very next call | It can't be. It runs out by itself |

### Sign your app in

Anyone can do this for their own app, and there is nothing to ask us for. It is standard OAuth 2.1
(authorization code, S256 PKCE, dynamic client registration), new on this API in 1.5.0, and it is
the same sign-in the [MCP connector](mcp.md#how-the-url-sign-in-works) uses. Point an OAuth library
at the first address and it finds the rest.

| | |
|---|---|
| All the addresses, for a library | `https://api.doubledone.app/.well-known/oauth-authorization-server` |
| Register the app | `POST https://api.doubledone.app/register` |
| Sign the person in | `https://api.doubledone.app/authorize`, in their browser |
| Get and refresh tokens | `POST https://api.doubledone.app/token` |

1. **Register.** Send `client_name` (shown on the sign-in page), `redirect_uris`, and
   `"token_endpoint_auth_method": "none"`. You get a `client_id` and no secret. A registration
   lasts 90 days, so the simplest thing is to register again at each sign-in.
   - A desktop app registers `http://127.0.0.1/callback`, and can then listen on **any free port**.
   - A phone app can register a scheme of its own, such as `myplanner://callback`.
   - A website registers its exact `https://` address.
   - No address may hold a `#`, or be a link that only opens a browser (`intent:`,
     `microsoft-edge:` and the like). The sign-in page refuses those.
2. **Open the browser** at `/authorize` with `response_type=code`, `client_id`, `redirect_uri`,
   `scope=tasks`, a random `state`, and a PKCE `code_challenge` with
   `code_challenge_method=S256`. The last page names your app and where its access is going, such as
   "an app on this device". The person needs a DoubleDone account already. An email without
   one gets no code, and the page doesn't say so, so that it can't be used to look people up.
3. **Swap the code.** The browser comes back to your redirect with a `code`, good for 10 minutes
   and one use. Check that `state` is yours, then post `grant_type=authorization_code`, `code`,
   `redirect_uri`, `client_id` and `code_verifier` to `/token`, form-encoded. You get an
   `access_token` for an hour and a `refresh_token`.
4. **Refresh.** When the hour is up, post `grant_type=refresh_token`, `refresh_token` and
   `client_id`. **Save the new `refresh_token` every time,** because it replaces the old one.

| You get | Do this |
|---|---|
| `401` from the API | Refresh, then try once more |
| `401` again straight after a refresh, or `invalid_grant` or `invalid_client` from `/token` | The sign-in is over (or, for `invalid_client`, the registration is). Register and ask the person to sign in again |
| `503` from the API | The sign-in is fine. Wait a few seconds and try again |
| `429` from the API | Wait as long as `Retry-After` says |
| `403` with `error code: 1010` | The network in front of the API doesn't take your HTTP client's stock name (Python's `urllib` and old Java are two). Send a `User-Agent` of your own |

**What ends a sign-in:**

- 30 days, however much it is used.
- **Disconnect AI connectors.** It ends every signed-in app and assistant at once.
- Signing out of DoubleDone on any device (within the hour), or deleting the account.
- The same person signing in again with the **same `client_id`**, at once. So each device registers
  for itself. A new registration leaves the earlier sign-ins running until their 30 days are up.

**What it allows:** everything on this API and on the [MCP server](mcp.md), removing tasks included.
There is no read-only version, so an app that should never delete has to keep that rule itself.
Store the tokens where the system keeps passwords (Windows Credential Manager, the macOS Keychain),
never in a shared file. The same token works on both surfaces, unless you ask for one with the OAuth
`resource` parameter: exactly `https://api.doubledone.app/api/v1`, with no slash at the end, works
here only.

A whole desktop sign-in in Python, with nothing to install:

```python
import base64, hashlib, json, secrets, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer

HOST = "https://api.doubledone.app"


def call(path, body=None, form=False, token=None):
    headers = {"User-Agent": "my-planner/1.0"}  # name your app: some stock client names are refused
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if body is not None:
        data = (urllib.parse.urlencode(body) if form else json.dumps(body)).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
    with urllib.request.urlopen(urllib.request.Request(HOST + path, data, headers)) as reply:
        return json.load(reply)


# 1. Register this app. It is free, instant and good for 90 days.
app = call("/register", {
    "client_name": "My planner",
    "redirect_uris": ["http://127.0.0.1/callback"],
    "token_endpoint_auth_method": "none",
})

# 2. Open the browser, and wait for it to come back to a free port on this computer.
came_back = {}


class Catch(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        if url.path == "/callback":
            came_back.update(urllib.parse.parse_qsl(url.query))
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"Done. You can close this tab.")

    def log_message(self, *args):
        pass


server = HTTPServer(("127.0.0.1", 0), Catch)
redirect = f"http://127.0.0.1:{server.server_port}/callback"
verifier, state = secrets.token_urlsafe(48), secrets.token_urlsafe(16)
challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
webbrowser.open(f"{HOST}/authorize?" + urllib.parse.urlencode({
    "response_type": "code", "client_id": app["client_id"], "redirect_uri": redirect, "scope": "tasks",
    "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
}))
while not came_back:
    server.handle_request()
if came_back.get("state") != state or "code" not in came_back:
    raise SystemExit("Not signed in.")

# 3. Swap the code for tokens. Keep the refresh token somewhere safe.
tokens = call("/token", {
    "grant_type": "authorization_code", "code": came_back["code"], "redirect_uri": redirect,
    "client_id": app["client_id"], "code_verifier": verifier,
}, form=True)

# Today, the way the app shows it.
for task in call("/api/v1/tasks?today=true&repeats=true", token=tokens["access_token"])["tasks"]:
    print("-", task["title"])



# 4. The hour runs out. When a call answers 401, run this and make the call once more.
def refresh():
    global tokens
    tokens = call("/token", {
        "grant_type": "refresh_token", "refresh_token": tokens["refresh_token"], "client_id": app["client_id"],
    }, form=True)
    # Save the new tokens["refresh_token"] here: it replaces the old one.
```

### Copy my token

**Where to get it.** In the app, signed in: **Settings → AI → AI agent access (MCP) → Copy my
token**. It is the same token the MCP server's pasted-token path uses.

**What it is.** Your Supabase access token, the one your signed-in app session uses. It lasts
about an hour, then you copy a fresh one. It is your own session, not a key limited to this API,
so treat it like a password for that hour and keep it out of shared code and logs.

**There is no early revoke.** Signing out ends the session's refresh tokens, not an access token
already copied, so a copied token keeps working until it expires. (Settings' **Disconnect AI
connectors** ends signed-in apps and assistants. It does not touch a copied token.)

### How a token is checked

Before any call reaches your data, the Worker verifies the Supabase access token's signature
against Supabase's published keys, its issuer and its expiry
([`server/src/verify.ts`](../server/src/verify.ts)). For a signed-in app, the sign-in service checks
its own token first, and then hands the call on with your Supabase token, which the app never sees.
A missing, expired or forged token is a `401` with a plain message, never a `502`, and its
`WWW-Authenticate` header points at the sign-in (RFC 9728). If the Worker briefly can't reach the
key set, a good pasted token gets the same `401` and a signed-in app a `503`, and a retry a moment
later usually clears it.

---

## Endpoints

| Method | Path | Does | Success |
|---|---|---|---|
| `GET` | `/tasks` | List your tasks. One read mode per call: `?q`, `?upcoming` or `?today` (see [Reading](#reading-get-tasks)). | `200 { "tasks": [ … ] }` |
| `POST` | `/tasks` | Create a task, or a task with its linked steps. | `201 { "task": … }`, or `201 { "task": …, "steps": [ … ] }` |
| `POST` | `/tasks/{id}/steps` | Break a task already on your list into linked steps (see [Linked steps](#linked-steps)). | `201 { "task": …, "steps": [ … ] }` |
| `GET` | `/tasks/{id}` | Get one task. | `200 { "task": … }` |
| `PATCH` | `/tasks/{id}` | Change a task's title, done, due day, repeat or parts. | `200 { "task": … }`, plus `"finished": [ … ]` when closing a step finished its big task |
| `DELETE` | `/tasks/{id}` | Remove a task (a soft delete). | `204`, no body |

Every path above is relative to the base URL, so the full collection URL is
`https://api.doubledone.app/api/v1/tasks`.

---

## The task object

```json
{
  "id": "api-mgd4w7z1-k2p9qd",
  "title": "Water the plants",
  "done": false,
  "due": null,
  "recurrence": { "kind": "weekly", "weekdays": [1, 3, 5], "start": "2026-10-05" },
  "repeats": "Mon, Wed, Fri",
  "partsTotal": null,
  "partsDone": null,
  "parentId": null,
  "parentTitle": null,
  "hidden": false,
  "createdAt": "2026-10-05T01:12:09.412+00:00",
  "completedAt": null
}
```

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Treat it as opaque. Tasks made through this API start `api-`, tasks made by an agent start `mcp-`, and the app makes its own. |
| `title` | string | The task's words. |
| `done` | boolean | Whether a **one-off** is finished. A repeating task is ticked one day at a time, so its `done` stays `false` (see [Repeats and `done`](#repeats-and-done)). |
| `due` | string or null | `YYYY-MM-DD` for a dated one-off. `null` means undated, which the app shows on Today. In an `upcoming` listing only, a repeating task carries the day it next lands here. |
| `recurrence` | object or null | The stored repeat rule, or `null` for a one-off. See [Recurrence](#recurrence). |
| `repeats` | string or null | A short English summary of the rule, such as `"every day"`, `"Mon, Wed, Fri"`, `"every 3 days"` or `"every month on the 1st"`. `null` for a one-off. |
| `partsTotal` | integer or null | The number of parts a one-off is tracked in (the app's **Track in steps**, such as 10 for a ten-episode series), or `null` for a whole task. See [Parts](#parts). |
| `partsDone` | integer or null | How many of those parts are ticked, from 0 to `partsTotal`, or `null` for a whole task. The task is done when every part is. |
| `parentId` | string or null | For a **step**, the id of the big task it belongs to. Ticking the last step closes that task. `null` for any other task. See [Linked steps](#linked-steps). |
| `parentTitle` | string or null | For a step, its big task's title as the step recorded it when it was made. It is not updated when the big task is renamed, and steps made before the app's 1.8.0 may not carry it. |
| `hidden` | boolean | `true` while the task waits behind its steps: broken down here, by an agent or in the app, or made tiny in the app. Its steps close it, or bring it back. |
| `createdAt` | string | When the task was made. |
| `completedAt` | string or null | When a one-off was finished, or `null`. |

A task is **never both dated and recurring**. It has a `due` day, or a `recurrence`, or
neither. (The one exception is the `upcoming` listing described below, where a repeat's next
day is shown in `due` for convenience. Nothing is stored that way.)

Those thirteen fields are the whole shape. See [What this API does not expose](#what-this-api-does-not-expose)
for what is left out on purpose. The parts counts are cleaned the way the app cleans them before
they reach you (whole numbers, `partsDone` never above `partsTotal`), so a malformed value a
device once wrote reads as a whole task rather than as nonsense.

---

## Reading: `GET /tasks`

`GET /tasks` picks **one** read mode from the query string. When more than one is given, the
first match wins in this order: `q`, then `upcoming`, then `today`, then the plain list.

| Query | Returns | Order |
|---|---|---|
| `?q=<text>` | Your **open** tasks whose title contains the text, ignoring case. At most 50. An empty `?q=` returns your first 50 open tasks. | Oldest first |
| `?upcoming=<days>` | A look-ahead window: your open one-offs dated **after today** up to and including today plus `days`, and the **next occurrence** of each repeating task inside that window. `days` is rounded down and clamped to 1 to 30. A value that is not a number uses 7. A bare `?upcoming` with no value looks 7 days ahead too. | By date |
| `?today=true` | Open one-offs that are undated or due today or earlier. Repeating tasks are **not** included. Only the exact value `true` turns this on. | Oldest first |
| `?today=true&repeats=true` | The same, plus each **repeating** task due today that is not yet ticked or skipped for today. This is the app's own Today, and what the MCP `list_today` tool lists. A repeat's `due` stays `null`, and its `recurrence` tells you what it is. `repeats` does nothing on its own or with the other modes. | Oldest first |
| *(none)* | Every task you have that is not deleted: open and finished, one-off and repeating. | Oldest first |

"Open" means not finished and not removed. The search, look-ahead and Today modes also leave out
a task waiting behind its steps (`hidden: true`), because the app hides it until its steps are
done. The plain list and `GET /tasks/{id}` return it, marked `hidden`.

More on `upcoming`:

- The window starts **tomorrow**. Tasks due today belong to `?today=true`, with `repeats=true` for the repeating ones.
- A repeat that is already ticked or skipped for its next day shows the occurrence after that,
  if one falls inside the window. A repeat with no occurrence in the window is left out.
- Each repeat in the result carries that next day in `due`, alongside its `recurrence`.

---

## Creating: `POST /tasks`

```json
{ "title": "Book the dentist" }
{ "title": "Renew the rego", "due": "2026-10-20" }
{ "title": "Water the plants", "repeat": { "kind": "weekly", "weekdays": [1, 3, 5] } }
{ "title": "Watch Severance", "partsTotal": 10 }
{ "title": "Clear the garage", "steps": [{ "title": "Bag up the rubbish", "minutes": 5 }, { "title": "Take it to the tip", "minutes": 30 }] }
```

| Field | Required | Rules |
|---|---|---|
| `title` | yes | A non-empty string. Leading and trailing spaces are trimmed. |
| `due` | no | A `YYYY-MM-DD` day for a one-off. A day of today or earlier shows on Today, as in the app. Only the shape is checked here (unlike `day` on an update), so send a real calendar day. |
| `repeat` | no | A repeat rule (see [Recurrence](#recurrence)). |
| `partsTotal` | no | A whole number from 2 to 50, to track the new one-off in parts, starting at none done. A `due` day is fine. A `repeat` is a `400`, because a repeat is ticked by the day. |
| `steps` | no | 2 to 20 linked steps (see [Linked steps](#linked-steps)), to create the task already broken down, in **one** write. Not with `due`, `repeat` or `partsTotal` (a `400`): the big task has no day of its own, so give a step its own `due` instead. The title can then be at most 500 characters. |

Send `due` **or** `repeat`, never both (that is a `400`). With neither, the task is undated,
which puts it on your Today in the app. New tasks always start open. Answers `201` with the
created task, or, with `steps`, `201 { "task": …, "steps": [ … ] }`: the big task (`hidden: true`)
and its steps in the order given.

---

## Updating: `PATCH /tasks/{id}`

Send any of these. At least one is required.

| Field | Rules |
|---|---|
| `title` | A non-empty string, trimmed. |
| `done` | A JSON boolean (`true` or `false`, not a string). |
| `day` | A `YYYY-MM-DD` day, and a real one (`2026-02-30` is refused). With `done`: the day to tick or un-tick on a repeating task, your today unless you say (see [Days and time zones](#days-and-time-zones)). With a new `repeat` on a task that is already done, and no `done`: the day it was finished, so that finish is kept on that day. |
| `due` | A `YYYY-MM-DD` day, or `null` to clear the date. Setting a day stops any repeat. As on create, only the shape is checked. |
| `repeat` | A repeat rule, or `null` to stop repeating. Setting a rule clears the due day. On a task that is already done it opens the task again as a repeat (`done: false`, `completedAt: null`) and keeps its finish as a tick on the day it was finished. |
| `partsTotal` | A whole number from 2 to 50 to track the task in parts, or `null` to make it one whole task again. See [Parts](#parts). |
| `partsDone` | A whole number: how many parts are ticked, as an **absolute** count. See [Parts](#parts). |

`due` and `repeat` both non-null in one call is a `400`, because each one clears the other. So is
more than one of `done`, `partsTotal` and `partsDone`, because each of them can finish the task,
and so is `partsTotal` or `partsDone` with a non-null `repeat`. Answers `200` with the task as it
now stands, `404` if there is no such task, or `409` if the task as it stands does not allow the
change (see below).

A change of title or due day alone is written straight away. Anything with `done`, `partsTotal`,
`partsDone` or a non-null `repeat` reads the task first and then makes **one** write, or none:
closing a one-off that is already done, or sending the `partsDone` it already has, answers `200`
with the task unchanged, so a retry is harmless and never re-stamps `completedAt`. A new `repeat`
is a `409` on a task tracked in parts, a task waiting on its steps (the hidden big task of a
breakdown, or a task made tiny) and a step of a breakdown, because each of those closes by being
done once. `done` on a task waiting on its steps is a `409` too: tick its steps, and the app closes
it or brings it back.

Closing a **step** (`done: true`, or the `partsDone` or `partsTotal` that ticks its last part) also
walks up to its big task, and the answer adds `"finished": [ … ]` when that closed it. See
[The last step closes the big task](#the-last-step-closes-the-big-task).

### Repeats and `done`

The app ticks a repeating task one day at a time and never closes the series, and this API does
the same:

- **`done: true` on a repeating task** ticks it for one day, in the same per-day record the app
  writes, and leaves the series running. The returned task still shows `done: false` with its
  `repeats` summary. The day is **your today** unless you send `day` (see
  [Days and time zones](#days-and-time-zones)).
- **`done: false` on a repeating task** un-ticks that day **on the server only**. A device that
  has already synced the tick brings it back on its next open, because the app keeps ticks on
  purpose.
- **A one-off** closes with `done: true` (stamping `completedAt`) and reopens with `done: false`
  (clearing it).
- A `done` write reads the task first and judges it by its shape **after** your change. So
  `{ "done": true, "repeat": null }` stops the repeat and closes the one-off it becomes.
- Completing never ends a repeat. To stop one, send `"repeat": null`.
- Skipping a day of a repeat is something only the app does. This API can see that a day was
  skipped (it shapes `upcoming`, and Today with `repeats=true`) but cannot skip one.

### Parts

A task tracked in parts is the app's **Track in steps**: one thing done in several goes, such as a
ten-episode series, shown in the app as "3 / 10" with a bar. It is always a one-off, and it is done
exactly when every part is.

- **`partsDone`** sets how many parts are ticked, as an absolute count, so a retried request lands
  the same row. It only goes **forward**: lower than the current count is a `409`, above
  `partsTotal` is a `400`, and the count it already has answers `200` with no write. Reaching
  `partsTotal` finishes the task and stamps `completedAt`. On a task already done it writes nothing
  and answers `200` with the task as it stands, as closing a done task does.
- **`done: true`** on a task in parts fills every part, as **Done** in the app's Focus does.
  **`done: false`** on one is a `409`.
- **`partsTotal`** resizes it. Progress carries over, and a total at or below the parts already
  ticked finishes it. On a whole task it starts the count at none done. It is a `409` on a
  repeating task, a done task and a task waiting on its steps. **`partsTotal: null`** makes it one
  whole task again and leaves `done` as it was.
- `partsDone` on a whole task is a `409`: send `partsTotal` first.

**Why parts only go forward.** Every device keeps the highest count it has ever seen for a task,
so a count lowered here would spring straight back the next time a phone syncs. The app's own
"Undo a step" holds only until the count has synced, which a count set here already has, so it cannot
take this one back either (an undo of the last part of a task finished here puts it straight back in
Done on the next sync). If a count does need to start again, send `partsTotal: null`, then
`partsTotal` again, which starts at none done. A device that has not synced between those two calls
still holds the old count, and its next sync brings that count back.

**The MCP server counts differently, on purpose.** An agent's `complete_task` moves a task in parts
forward one part at a time, relative to where it is, because a model reasons best with "one more".
Here the count is absolute, because an HTTP integration retries. Both run the same code and write
the same columns.

Each parts write is pinned to the counts the API read, so a tick or resize made on a phone in the
same moment is never overwritten. If one lands in between, the write matches nothing and the
answer is a `409` saying the task changed just now: read it again and retry.

---

## Linked steps

A task broken into steps is the app's **Break it down**: the big task stays a task of its own,
hidden (`hidden: true`), and each step is a task with a `parentId`. When the **last** step is
ticked, here, by an agent or in the app, the big task closes itself and lands in the Calendar with
its steps.

### Breaking a task down: `POST /tasks/{id}/steps`

```json
{ "steps": [
  { "title": "Bag up the rubbish", "minutes": 5 },
  { "title": "Sweep the floor" },
  { "title": "Take it to the tip", "minutes": 30, "due": "2026-10-25" }
] }
```

| Step field | Required | Rules |
|---|---|---|
| `title` | yes | A non-empty string, up to 500 characters. A leading `• `, `- `, `* ` or `1. ` is dropped, and a trailing `(5 min)` becomes the step's minutes. |
| `minutes` | no | A whole number from 1 to 480 (rounded if it is not whole). It is written into the title as `(5 min)`, the app's own wording in English, Spanish, French and Italian. |
| `due` | no | A real calendar day, `YYYY-MM-DD`. Without it the step is on Today. |

Send 2 to 20 steps, in the order they will be done, and nothing else in the body. Two at least,
because in the app a big task with a single step comes back to Today when it is ticked rather than
closing itself, so a one-step breakdown would never close. Answers `201 { "task": …, "steps": [ … ] }`:
the task, now `hidden`, and the steps in the order given. It is a `404` for no such task, and a
`409` if the task is done, repeats, is tracked in parts (send `partsTotal: null` first) or already
waits on its steps.

The steps are written first, and only then is the task hidden, by a write pinned to the task
exactly as it was read. If it changed on a phone in that moment, the steps just written are removed
again and the answer is a `409` with nothing added. (If even that removal fails, the answer is a
`502` saying some steps may have landed, so list your tasks.) If the answer to that write is lost (a
dropped connection, a gateway error, which can come back after the write has landed), the task is
read again before anything is removed: hidden means the breakdown stands, and the answer is the
`201`; still visible means the steps are removed and the answer is a `502`, with nothing added; a
read that fails too removes nothing and is the same "may have landed" `502`. A token that expired in
that moment is the `401`, and its message says the steps were added without the task being hidden,
so list your tasks before you retry. The task's own title, due day and
everything else about it are left as they were. Its `due` day stays on the task, but the app's
Calendar does not show it there while it waits on its steps, the same as for a task broken down in the
app.

**To undo a breakdown**, delete all its steps, done ones too. On its next open the app sees a big
task with every step gone and brings it back to Today, open, as it was. Two or more done steps left
behind would make the app finish it instead (see Deleting); a `DELETE` of the big task answers with
the id of every step it still has.

`POST /tasks` with `steps` does the same for a task that is not on your list yet, in a single
write.

### The last step closes the big task

Closing a step walks up to its big task, which is finished **only when that is certain**: it is
still hidden and open, it was broken down (not made tiny in the app), it has two or more steps in
its current round, and every step is done. It is marked done, dated to the step, and the answer
lists it in `"finished"`, with any big task above it that closed too, the topmost last.
Everything else is left to the app's own repair, which runs every time DoubleDone opens: a task
made tiny, a big task with a single step (the app brings it back to Today), and any finish a phone
beat us to. So no `finished` in the answer does not mean the big task never will close. Reopening a
step (`done: false`) reopens the step alone, never the big task it closed, as in the app.

A big task's rename is not copied onto its steps' `parentTitle`.

---

## Deleting: `DELETE /tasks/{id}`

A soft delete. The row is tombstoned (its `deleted_at` is set), the same way the app removes a
task, so the removal syncs to your other devices instead of leaving a ghost behind. Answers
`204` with no body. It answers `204` even when the id matches nothing, so a repeated delete is
harmless, and a repeat never moves the first removal's time (the app reads it to keep Undo on offer
and to recognise a task folded by Combine). A removed task no longer appears in any listing and
`GET /tasks/{id}` answers `404`.

A task waiting on its steps (`hidden: true`) is a `409`: deleted alone, it would leave its steps
listed with nothing left to close. The `409` carries `stepIds`, the id of every step it still has,
done ones too. Delete **all** of them, and the app brings it back on its next open, after which it
deletes like any task. Leave two or more done steps behind and every step it has left is done, so
the app's repair **finishes** it instead (it lands in Done today and the Calendar), and the message
says so when that is the case. Deleting a step deletes that step alone, the same as Remove in the
app. A delete reads the task first, and if it changed between that read and the
write (deleted or broken down elsewhere), the answer is a `409`: read it again and retry.

---

## Recurrence

You send a `repeat` rule. The API stores and returns a normalised `recurrence`, plus the English
`repeats` summary.

```json
{ "kind": "daily" }
{ "kind": "weekly", "weekdays": [1, 3, 5] }
{ "kind": "every_n_days", "days": 3, "start": "2026-10-10" }
{ "kind": "monthly", "day": 1 }
```

| `repeat.kind` | Fields you send | Stored and returned as | Summary |
|---|---|---|---|
| `daily` | `start` (optional) | `{ "kind": "daily", "start": "…" }` | `every day` |
| `weekly` | `weekdays` (required: a non-empty list of whole numbers, `0` = Sunday to `6` = Saturday), `start` (optional) | `{ "kind": "weekly", "weekdays": […], "start": "…" }` | `Mon, Wed, Fri` (all seven days reads `every day`) |
| `every_n_days` | `days` (required: a whole number, 1 or more), `start` (optional) | `{ "kind": "interval", "days": 3, "anchor": "…" }` | `every 3 days` (every 1 day reads `every day`) |
| `monthly` | `day` (optional, 1 to 31), `start` (optional) | `{ "kind": "monthly", "day": 1, "start": "…" }` | `every month on the 1st` |

- **`start`** is a `YYYY-MM-DD` day the repeat begins on, and defaults to your today. A daily,
  weekly or monthly repeat is not due before its start.
- **`every_n_days`** counts from its anchor, which is `start`, or today when there is none. It
  comes back as `kind: "interval"` with that `anchor`, so translate it back to `every_n_days`
  before sending it again.
- **`monthly`** defaults its `day` to the day of the month of `start`, or of today when there is
  no `start`. A month with no such day uses its **last** day, so "the 31st" is the 28th (or 29th)
  in February and the 30th in April. It clamps rather than skips, because the months a skip
  would quietly drop are exactly the ones a rent or a bill cannot afford to miss.
- An unknown `kind`, an empty `weekdays`, a `days` below 1, a `day` outside 1 to 31 or an
  unreadable `start` is a calm `400`.

One function, `buildRecurrence` in [`server/src/cadence.ts`](../server/src/cadence.ts),
translates every rule, for this API and for the MCP server alike, and it mirrors the app's own
repeat shapes. That is why a repeat made anywhere looks the same everywhere.

---

## Days and time zones

Every "today" on this API is **your own calendar day**, in the time zone your account keeps once
you connect an assistant (since 1.4.0, 2 Nov 2026). That covers `?today=true`, the `upcoming`
window, the default `start` and `every_n_days` anchor of a new repeat, a monthly repeat's default
day, the default day of a tick, and the day a closed step's finish is dated to. MCP uses the same
day.

- **Where the zone comes from.** Allowing an app or an assistant on the sign-in page, or tapping
  Copy my token in Settings, keeps your device's time-zone name (such as `Australia/Melbourne`) on
  your account, and Supabase puts it in every access token
  (`user_metadata.tz`). The API reads it from the token it has just verified, so a token copied
  after that carries your day. Disconnect AI connectors clears it.
- **Without a zone it is the UTC day,** as before: a token copied before the change, or a zone
  that does not validate. In Melbourne the UTC day is still yesterday's date until 10 am, or 11 am
  during daylight saving.
- Wherever a particular day matters, you can still pass it: `day` on a tick, `start` on a repeat,
  `due` on a one-off. A day you send always wins.

---

## Errors

Every error from the task endpoints is JSON, `{ "error": "<plain message>" }`, with the open CORS
headers, so a browser integration can read it. Malformed input is always a `400`, never a `500`
and never a leaked upstream status.

| Status | When |
|---|---|
| `400` | The body is not valid JSON, a field breaks the rules above (an empty or missing title, a badly shaped `due`, an unreadable `repeat`, `due` and `repeat` together, a `day` that is not a real calendar day, a `day` without `done` or a new `repeat`, a `partsTotal` or `partsDone` that is not a whole number in range, more than one of `done` / `partsTotal` / `partsDone`, parts with a repeat, a `partsDone` above the task's `partsTotal`, fewer than 2 or more than 20 steps, a step that breaks its rules, steps with a `due`, `repeat` or `partsTotal`, anything but `steps` in a steps body, nothing to update), or a task id in the path will not decode. |
| `401` | No bearer token, a token that fails verification (expired, forged or otherwise invalid), or Supabase refusing the token. The message says how to get a good one, and `WWW-Authenticate` points at the sign-in. |
| `404` | No such task, or a task you have removed. Also an unknown path: under `/api/v1` after the token check, and any other `/api/` path with `not found (use /api/v1)`. |
| `405` | A method the path does not support. |
| `409` | The task as it stands does not allow the change: a lower `partsDone`, `done: false` on a task in parts, parts on a repeating, done or waiting task, a repeat on a task in parts, a waiting task or a step, `done` on a task waiting on its steps, steps for a task that is done, repeats, is in parts or already waits on its steps, deleting a task waiting on its steps. Or the task changed between the read and the write, so read it again and retry. |
| `429` | More than 60 calls in a minute from one account. `Retry-After` says how long to wait, and nothing was read or changed. |
| `413` | A declared request size over 2,000,000 bytes. This one is plain text, sent by the Worker before the API runs. |
| `500` | Something went wrong on our side. Still JSON with CORS. After a `POST`, what you sent may have been saved all the same, so list your tasks before you try again. Anything else is safe to try again in a moment. |
| `502` | Supabase itself failed (anything other than refusing the token), a create came back with no row, or a breakdown that could not be finished could not be undone either (some steps may have landed). |
| `503` | A signed-in app's token could not be checked just now. The sign-in is fine, so wait for `Retry-After` and try again. |

---

## Limits

- **Request size.** A request declaring more than 2,000,000 bytes is refused with a `413`.
- **Search** returns at most 50 tasks.
- **Look-ahead** is 1 to 30 days.
- **A breakdown** is 2 to 20 steps a call, each title up to 500 characters.
- **No pagination parameter.** A list comes back as a single response, in the order shown in
  [Reading](#reading-get-tasks). The database caps how many rows one read returns (1,000 is Supabase's
  usual setting), and the plain list is oldest first with finished tasks included, so on a very long
  list it is the newest tasks that are left out. For what is open, use `?today=true&repeats=true`,
  `?upcoming` and `?q`.
- **Rate limit.** About 60 calls a minute for each account, across all its apps and tokens. A sign-in
  that has ended is counted on its own, so an old app can't use up the calls of one you kept. Past it
  you get a `429` with `Retry-After`. Please check for changes no more often than your app needs:
  every few minutes is plenty for a board.

---

## What this API does not expose

The API reads and writes only your own rows in your own task list, and returns only the thirteen
fields above. Left out on purpose:

- **Where you left off.** The one-line note you keep on a task in the app (new in 1.8.0) is never
  returned here, and it cannot be written here. Every read names its columns and that note is not
  among them. It stays in the app and your own synced account, and is never copied onto a shared
  list.
- **Shared lists (Ours).** The API never reads or writes a shared list, so your partner's list and
  words are out of its reach. A task you have brought from Ours onto your own Today is a row in
  your own list, so it appears here like any other task you own, without its link to the shared
  list. When it is ticked here, the app marks it done on the shared list too, the next time you come to
  Today.
- **Anyone else's data.** Your verified token plus row-level security scopes every call to your
  account, and the Worker holds no elevated key. For a signed-in app it keeps your own sign-in keys,
  the long-lived one encrypted, and uses them only for your calls (see
  [what the server keeps](mcp.md#what-the-server-keeps-for-a-url-connection)).
- **The app's working detail.** Pins, "a lot" marks, effort estimates, the bookkeeping behind a
  tiny or combined task, per-day tick and skip lists and internal timestamps. (An app's token
  begins with your account's id, so treat tokens as opaque. The
  tick and skip lists are read to shape `upcoming` and Today with `repeats=true`, never returned, and
  whether a task was made
  tiny is read only to leave its close to the app.) Parts are exposed, as `partsTotal` and
  `partsDone`, and so are step links, as `parentId`, `parentTitle` and `hidden`. Making a task tiny
  is app-only.
- **The rest of the app.** Routines, rhythms, scrapbooks, settings, Premium and billing are not
  on this API.
- **AI.** No endpoint here calls a model. Proposing steps for a dreaded task is the MCP
  `break_down` tool. Steps you already have are written here with `steps`.

---

## Examples

```bash
TOKEN="<paste your token>"
BASE="https://api.doubledone.app/api/v1"

# Today's open one-offs (undated, due today or earlier)
curl -s "$BASE/tasks?today=true" -H "Authorization: Bearer $TOKEN"

# Today as the app shows it: those, plus the repeating tasks due today
curl -s "$BASE/tasks?today=true&repeats=true" -H "Authorization: Bearer $TOKEN"

# Search your open tasks
curl -s "$BASE/tasks?q=dentist" -H "Authorization: Bearer $TOKEN"

# The next 14 days: future one-offs plus each repeat's next occurrence
curl -s "$BASE/tasks?upcoming=14" -H "Authorization: Bearer $TOKEN"

# Add one (undated, so it shows on Today in the app)
curl -s -X POST "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"title":"Book the dentist"}'

# Add one for a set day
curl -s -X POST "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"title":"Renew the rego","due":"2026-10-20"}'

# Add a repeating one (Monday, Wednesday and Friday)
curl -s -X POST "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" \
  -d '{"title":"Water the plants","repeat":{"kind":"weekly","weekdays":[1,3,5]}}'

# Rent on the 31st, which lands on the last day of shorter months
curl -s -X POST "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" \
  -d '{"title":"Pay the rent","repeat":{"kind":"monthly","day":31}}'

# Finish a one-off
curl -s -X PATCH "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"done":true}'

# Tick a repeat for the person's local date
curl -s -X PATCH "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"done":true,"day":"2026-10-06"}'

# Turn a dated task into a daily repeat (this clears its due day)
curl -s -X PATCH "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"repeat":{"kind":"daily"}}'

# Stop a repeat
curl -s -X PATCH "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"repeat":null}'

# Track a series in ten parts, then mark three of them watched
curl -s -X POST "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"title":"Watch Severance","partsTotal":10}'
curl -s -X PATCH "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" -d '{"partsDone":3}'

# Break a task you have into linked steps (the last one ticked closes it)
curl -s -X POST "$BASE/tasks/<id>/steps" -H "Authorization: Bearer $TOKEN" \
  -H "content-type: application/json" \
  -d '{"steps":[{"title":"Bag up the rubbish","minutes":5},{"title":"Take it to the tip","minutes":30}]}'

# Remove one
curl -s -X DELETE "$BASE/tasks/<id>" -H "Authorization: Bearer $TOKEN"
```

---

## Where the code lives

| File | What it holds |
|---|---|
| [`server/src/api.ts`](../server/src/api.ts) | The routes, body checks, read modes and the task shape |
| [`server/src/openapi.ts`](../server/src/openapi.ts) | The OpenAPI 3.1 spec and the Swagger UI page |
| [`server/src/cadence.ts`](../server/src/cadence.ts) | `buildRecurrence`, the due-today maths and the per-day tick, shared with MCP |
| [`server/src/steps.ts`](../server/src/steps.ts) | The parts arithmetic and its write guard, the step rows, and the finish walk, shared with MCP. [`settle-cases.json`](../server/src/settle-cases.json) holds the cases it and the app's own repair are both tested against |
| [`server/src/verify.ts`](../server/src/verify.ts) | Token verification |
| [`server/src/zone.ts`](../server/src/zone.ts) | Your own day: the time zone read from the verified token, or the UTC day without one. Shared with MCP |
| [`server/src/oauth.ts`](../server/src/oauth.ts) | The browser sign-in, shared with MCP, and the hand-over from an app's token to yours |
| [`server/src/index.ts`](../server/src/index.ts) | Routing on the Worker, including the request-size ceiling |
| [`server/src/api.test.ts`](../server/src/api.test.ts) | The unit tests for the routes, body checks, read modes and task shape |
| [`server/src/app-sign-in.test.ts`](../server/src/app-sign-in.test.ts) | An app's sign-in end to end: register, sign in, read, tick, 30 days of refreshing, disconnect |
| [`server/src/cadence.test.ts`](../server/src/cadence.test.ts) | The unit tests for the shared cadence maths |
