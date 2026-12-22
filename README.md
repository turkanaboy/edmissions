# EDMissions

The rave console for higher ed: open-source EDM with an audio-reactive visualizer,
an enrollment-ranked news feed, a research chat plus subject-tagged notes, a messaging-campaign
builder with persistent campus context and optional HTML templates, and a task list — one login-gated page.

## Quick start (local "lite" run)

Requires Node 24+.

```sh
npm install
cp .env.example .env    # set EDMISSIONS_USERS and EDMISSIONS_SESSION_SECRET
node --env-file=.env server/index.js   # http://localhost:3000
```

That's the complete lite experience: no API keys needed. The feed polls live RSS,
notes/campaigns/tasks all work, and the player uses your local music folder
(`data/music/` — drop mp3/ogg/flac files in it).

The command above loads the file explicitly. To set variables in PowerShell instead, run
`$env:EDMISSIONS_USERS="you:pass"; $env:EDMISSIONS_SESSION_SECRET="..."; npm start`

## Daily workflow

- **Research** opens with an editable nursing example when AI is available. Use Ctrl/Cmd+Enter to ask. Type a follow-up while you wait. Chat, drafts and unanswered questions survive a reload and clear when the tab closes or you log out. Slate-derived answers are never kept this way, so save those to notes.
- **News and tasks** show the top three headlines and open work. Delhi and SUNY stories lead, then national enrollment news. Choose **Filter** for lanes and stars or **Use this** to bring a source into another tool. Phones have News and Tasks shortcuts and a **More** menu.
- **Campaigns** starts with purpose, call to action and link. Expand audience, sources or writing options as needed. Field-specific preflight warnings link to the draft. Revising and generating creates a new history item.
- **Moments** shows when to start outreach. **Plan next cycle** copies an audience, lead time, channels and source for verification. Give each new seed a unique key to preserve earlier edits and deletions. The [spring newsletter](https://www.delhi.edu/academics/provost/newsletter/index.php) and [calendar](https://www.delhi.edu/academic-calendar/2027_Spring_V3.pdf) supply the 2027 event dates. Lead times are editable planning suggestions.
- **AVP Brief** refreshes after local changes. Use **Refresh AVP Brief** for changes made elsewhere. Preview, print and copy share the same decision summary and warnings. Expand the full memo for details. Nothing is distributed automatically.
- **Music** opens modes and transport. Search with music off, then select a mode to play results. Immersive is the default and fills the background. Spectrum uses only the header meter, and Still keeps the audio without animation. Your choice is remembered in this browser. Reduced motion forces Still.

### Add streaming (Jamendo)

Register a free client id at [devportal.jamendo.com](https://devportal.jamendo.com)
and set `EDMISSIONS_JAMENDO_CLIENT_ID`. Each intensity mode then streams from its
genre pool (see `config/content.json` → `modes`). If Jamendo is ever unreachable,
the player falls back to the local folder automatically.

### Add AI (research chat, summaries + campaigns)

Set `EDMISSIONS_OPENAPI_KEY` (an OpenAI API key) and restart. Research chat,
summaries, and text/HTML campaign writing appear; without the key those controls stay
hidden and everything else works. AI requests use the Responses API with
`gpt-5.6-luna`, high reasoning effort, capped output, and response storage disabled.
SUNY Delhi campus knowledge is seeded from approved official pages and reused in
campaigns and research answers.

### Research advisor

For nursing, the research desk answers budget and channel questions using public data, with
its sources listed under each answer. It uses BLS, NY Department of Labor, IPEDS (through the
Urban Institute), SUNY, and Census data. Responses are cached for 7 days. A source that fails
falls back to its last saved value, marked stale, or is reported as unavailable. NY Department
of Labor projections and program facts are seeded under `advisor` in `config/content.json`, so
re-verify them when those sources update. Projections are updated every other year.

- `EDMISSIONS_CENSUS_KEY`: Free [Census key](https://api.census.gov/data/key_signup.html). Census figures stay unavailable without it.
- `EDMISSIONS_BLS_KEY`: Optional free [BLS key](https://data.bls.gov/registrationEngine/) for higher daily limits.
- `EDMISSIONS_SLATE_AI_APPROVED=1`: Lets a user attach a fetched Slate table to one question.
  Set it only after SUNY Delhi approves sending Slate aggregates to OpenAI. The table is not
  stored, and counts of 1 to 4 are hidden, but an answer can repeat its numbers and a saved
  note keeps them. Totals can also reveal a hidden count. Chat copy and the ChatGPT handoff are disabled for Slate-derived conversations. Notes, tasks and brief selections may contain derived text and persist in SQLite. Review these before printing or sharing.

To judge advice quality against the live model and data (this uses real API credits):

```bash
node --env-file=.env scripts/advisor-eval.mjs
```

### Data Command Center

Use only institutionally approved aggregate endpoints. Approval to query Slate and approval to send aggregates to OpenAI are separate decisions. The AI flag controls only the latter.

The dashboard can fetch an aggregate Slate query on demand and refresh a cached
SUNY Delhi enrollment trend from New York Open Data. Paste the Slate web service
URL into the Data Command Center and select **Fetch from Slate**. The endpoint
must use HTTPS on a `delhi.edu` or `technolutions.net` host and return either a
JSON array of row objects or a CSV table.

Slate responses are limited to 1 MB, 1,000 rows, and 50 columns. Queries with
identity-bearing columns such as names, IDs, emails, birth dates, phone numbers,
or addresses are rejected. The endpoint URL and returned table are processed
only for that request and are never written to SQLite. SUNY public-data refreshes
remain manual, cached for 24 hours, and keep the last good snapshot when the
official source is unavailable.

## The modes

| Mode | Music | Visuals |
|---|---|---|
| Intense Focus | techno / hard electronic | full reactive spectrum |
| Vibing | house / melodic | radial pulse |
| Chill | lofi / ambient / bluegrass | slow drifting ambient |
| Off | silence | static background |

Genre pools, feed sources, ranking keywords, note subjects, and the campaign
template all live in `config/content.json` — edit and restart, no code changes.

## Deploying (Docker, behind a reverse proxy)

```sh
cp .env.example .env    # fill in the required values
docker compose up -d --build
```

The compose service mounts `./data` (SQLite + music), so redeploys keep your
notes, stars, tasks, and music. Configuration is copied into the image so its
campus seed cannot be masked by a stale host mount; after editing
`config/content.json`, rerun `docker compose up -d --build`.
`EDMISSIONS_TRUST_PROXY=1` is set for you.

Point a TLS subdomain at it. If your reverse proxy is a **container on its own
Docker network** (e.g. an existing nginx/Caddy stack from another project),
`docker-compose.yml` already joins that network via the external
`chiefofstaff_default` network — edit that name in `docker-compose.yml` if
your proxy's network is called something else (`docker network ls` to check),
then proxy to `http://edmissions:3000` (the compose service name) instead of a
`127.0.0.1:PORT` host address.

**Caddy**

```
edm.example.com {
    reverse_proxy edmissions:3000
}
```

**nginx**

```nginx
server {
    server_name edm.example.com;
    listen 443 ssl http2;
    # ssl_certificate / ssl_certificate_key ...

    location / {
        proxy_pass http://edmissions:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Research answers that pull data can take up to 150 seconds.
        proxy_read_timeout 180s;
    }
}
```

Forward `X-Forwarded-For` (Caddy does it by default), which the login rate
limiter needs to see real client IPs.

## Tests

```sh
npm test
```

Node's built-in test runner; no live network calls (Jamendo, feeds, and
OpenAI are all stubbed).

For the optional browser suite, make Playwright available locally or via `NODE_PATH` with Chromium installed or `CHROMIUM_PATH` set to a compatible executable. Run `node scripts/check-dashboard.mjs`. It uses a temporary database, simulated research and Slate results, and a silent audio fixture. Set `EDM_TEST_SCREENSHOTS` to a directory to capture sample views.

See the [desktop and phone screenshots and usability check](docs/audits/2026-12-21/README.md) for the December redesign.

## Env reference

Every variable is `EDMISSIONS_`-prefixed so nothing collides in a shared env
file — see [.env.example](.env.example) for the full annotated list.
