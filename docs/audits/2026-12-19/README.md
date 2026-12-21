⚠️ DEGRADED: single-context (project instructions require sequential review in the main thread)

# EDMissions product and workflow review

December 19, 2026 · Local revision `09967bd` · [Try the layout study](concept.html) · [Current laptop](current-laptop.png) · [Current phone](current-phone.png)

**Keep the music. Make the reason to come back a decision Nazely can take into a meeting.** The [original brief](../../brainstorms/2026-07-12-edmissions-rave-console-requirements.md) treats music as a reason to open EDMissions. The [November advisor plan](../../plans/2026-11-05-001-feat-research-hub-nursing-advisor-plan.md) gives her a reason to rely on it. The current screen sells the former much better than the latter.

Claude’s November project note says Nazely works in Microsoft Copilot. Whether she opens EDMissions regularly remains an open question. The best next experiment is to see if she can answer a concrete SUNY Delhi question here and carry a short, verifiable recommendation back to her existing tools. There is no adoption telemetry or user interview behind this review.

![Proposed research view with a sample decision, two program sources and a direct path to the AVP Brief](proposed.png)

The [interactive study](concept.html) demonstrates one path with illustrative text, silent music controls and two workspaces. Choose **Current** to compare against local screenshots or **Phone** to narrow the layout. Run the example, expand the sources, add a follow-up, then add and view the brief. The study uses the project's program references. It makes no live recommendation and saves nothing after reload.

## What I would fix first

### P1 · Protect unfinished research

**Reproduced.** Submit a question, type the next question while waiting, then let the reply arrive. The second draft disappears. [notes.js](../../../public/js/notes.js#L108) takes a copy of the submitted question, leaves the composer editable and clears its current value on success. The README allows up to 150 seconds for data-backed replies. That's enough time to type a follow-up or bring in a second source.

Keep the submitted question on its own pending row. Leave a fresh composer available for the next thought. A completed request should only update its own row. Provide **Retry** with the original text on failure. A pending answer should never steal focus from another workspace. Test both typing and **Ask research** from the feed during a delayed reply.

### P1 · Make saved work visible immediately

**Reproduced.** With one note and one task visible, I used the article workbench to save a note and create a task. Each SQLite table then had two records. Each panel still showed one. Adding a decision after building a brief left the preview saying “Nothing selected” until I explicitly refreshed it.

[workbench.js](../../../public/js/workbench.js#L17) writes to the server and announces success. [Tasks](../../../public/js/tasks.js), [Notes](../../../public/js/notes.js) and [Brief](../../../public/js/brief.js) maintain separate copies of their data. Reuse the app’s existing DOM event pattern to tell the affected panel what changed. Preserve drafts, filters and scroll position. If the new item falls outside the filter, show **Saved to Notes · View all**. For the brief, update the selection count immediately and invalidate any outdated copy or print preview. Make repeat clicks safe.

Two related dead ends deserve a regression test. In lite mode **Ask research** is enabled even though the question field is absent. With the note editor open, the same action fills a hidden question that I could see only after closing the editor. Offer **Save to notes** in lite mode. In AI mode keep the draft and show the pending question alongside it.

### P1 · Carry the evidence through to the final document

**Reproduced with a simulated response.** An unverified-figure warning appeared in chat but disappeared from the brief. The preview showed the long answer and a stale-source marker. The Markdown used by **Copy brief** kept the first paragraph and source link but dropped the marker and later qualifications. A reader can copy a stronger claim than the one they reviewed.

The paths diverge in [source-context.js](../../../public/js/source-context.js#L55), [the preview](../../../public/js/brief.js#L51) and [the Markdown formatter](../../../server/routes/briefs.js#L45). [The ChatGPT handoff](../../../public/js/research-chat-state.js#L25) also sends question and answer text to the clipboard without the separate server evidence list.

Build one short decision record with the recommendation, who it applies to, what would change it, the next test, source links and verification flags. Use it for preview, print and copy. Keep the full memo expandable. Show missing or stale evidence beside the conclusion, even with Sources collapsed. Verify all three outputs with a stale source, an unmatched figure and a second-paragraph caveat. Preserve the existing restriction on external handoff of Slate-derived chats. Review derived content in saved notes and briefs separately before enabling any new external handoff.

### P2 · Give the first screen a useful default

The interface has a recognizable identity. A generic recruitment placeholder hides the nursing advisor’s specific value. Five workspace subtitles, seven note filters, five feed lanes and four music modes compete for attention. On a 1366 × 768 laptop, the header and inactive player occupy 168 px. The feed fits one full sample story while an almost empty note list gets most of the remaining width.

| Surface | Change | How to tell it worked |
|---|---|---|
| Research | Keep a free-form question. Add an editable Delhi example and one recent item to resume. Identify nursing as the area with mapped evidence. | A first-time visitor can explain when to use the advisor and where to check the evidence. |
| Feed and tasks | Show three local headlines with publisher and date. Expand for excerpt, filters and **Use this**. Link a task back to its source. | A quick scan reveals three stories and the next action without scrolling inside a scroll area. |
| Phone | At 390 × 844 the idle header and player consume 391 px. The tab strip is 800 px wide in about 366 px. Use a compact player, visible Research and Brief destinations, and a labeled menu for Campaigns, Moments and Data. Give feed and tasks direct access. | The question, a next action and a way to reach the brief fit on screen. No horizontal search for hidden tabs. |
| Campaigns | The default form exposes 16 fields. Actions begin around y=1,211 on laptop and y=1,948 on phone. Start with purpose, CTA and link, the [required inputs](../../../server/routes/campaigns.js#L106). Group audience guidance, channel and timing, then collapse optional source fields and templates. Show the source title when attached. | The writer sees how to start and where to generate before scrolling. A preflight warning can take them back to the exact field. |
| Moments | All seven starter dates have passed. Offer **Plan next cycle** from a past item, asking for a verified date. Calculate “Start outreach by” from date minus lead time. | A fresh install explains how to add the next verified date. Existing edits survive a seed update. |
| Data | Lead with the latest public trend, period, freshness and the change from last year. Put the Slate URL form behind **Connect an aggregate query**. | A user without a Slate URL can still find a useful public indicator and its source. |

Keep the slanted neon logo, keyboard tab navigation, dark canvas and genuine audio analysis. Use upright, higher-contrast navigation text with one selection underline. Reserve the brightest color for the current action. Remove the small slogans under tabs before shrinking labels further.

### P2 · Make the motion explain the work

| Trigger | Visible response | Reduced motion |
|---|---|---|
| Start music | Expand transport only when needed. Show a small real spectrum in the header, with the full-room canvas opt-in. Allow music with a still background. | Static track title and play state. |
| Start research | Show the submitted question immediately and an elapsed wait. Only name a data source when the server confirms it. | Same text, no pulsing loop. |
| Receive research | Reveal the verdict and next action together over 180–220 ms with a 4 px rise. Keep typing focus and scroll stable. | Instant display and status announcement. |
| Save or queue | Update the count and destination row. Briefly tint the changed row and offer **View** or **Undo**. | Same count, label and action without the transition. |

Two player issues precede visual polish. With music **Off**, search returned a nonempty mocked queue and the display stayed on “Tuning in…”. [play()](../../../public/js/player.js#L20) exits before the search can render its result. Show results and invite a mode selection, or make Play open the mode picker. With reduced motion enabled, **Chill** still painted the canvas with an empty queue. [The visualizer](../../../public/js/visualizer.js) listens for mode changes, while the CSS reduction only covers CSS motion. Gate the animation loop on playback, visibility and the motion preference. Stop it on pause, failure, Off and preference changes.

## Documentation and maintenance

| Source | What needs reconciling |
|---|---|
| [PRODUCT.md](../../../PRODUCT.md) | Add the primary user, Copilot workflow hypothesis, nursing scope and a sample decision with a measurable outcome. The personal gift and musical identity are worth preserving. |
| [BACKLOG.md](../../../BACKLOG.md) | Preflight, lanes, workbench, moments and the brief have implementations. Record which acceptance checks remain open. The nursing advisor described as in progress is present in main. |
| Slate guidance | The backlog calls for a CSV pilot before direct access. [README](../../../README.md) and [the fetch route](../../../server/routes/data.js#L472) already support a direct URL. Distinguish authorization to fetch from authorization to attach aggregates to AI. The flag governs the latter. Document the actual decision and owner. Code presence does not establish institutional approval. |
| Local setup | The quick start copies an environment file, but the start script runs plain Node and [loadConfig](../../../server/config.js) reads the process environment. Document `node --env-file=.env server/index.js` for local file-based setup. Docker Compose already supplies the file. |
| [July audit](../2026-07-13-impeccable-audit.md) | Its 19/20 rating covered an earlier, smaller surface and a different rubric. Retain it as history. Add end-to-end browser checks for today’s cross-panel workflow. |
| Calendar and tests | [Seeds](../../../config/content.json#L88) end October 1, 2026. [Seeding](../../../server/routes/moments.js#L66) runs once per database. Updating the JSON alone will miss existing installations. Use stable keys to add new dates without overwriting manual edits. |

## What to validate before building more

1. **First release** — fix the lost draft, stale panels and inconsistent evidence. Cover the five handoff cases above with a small browser suite. Repair the two time-dependent fixtures.
2. **Next experiment** — try the compact layout with Nazely. Give her the subway question and ask for a short recommendation she would take into a meeting. Observe whether she finds the advisor, checks the audience and caveats, creates the follow-up and copies the brief unaided. Measure interaction time separately from model wait time.
3. **Decision after a week** — Which output did she reuse? Did she return for a second decision? If she uses a sourced brief inside Copilot but rarely opens the dashboard, investigate an approved handoff before investing in more dashboards or an MCP integration. If the music and feed bring her back, prioritize verified upcoming dates and resumable work. Keep the current Node, SQLite and vanilla JS stack for either experiment.

## Review evidence

I exercised the local app in headless Chromium with an isolated test database, sample feed, simulated research and mocked music results. I checked all five workspaces at 1366 × 768 and 390 × 844, with narrower spot checks, plus AI-off behavior and reduced motion. I did not test production, actual student data, live model quality, stream quality or real user behavior. The static scanner returned zero findings for `public/`. It cannot establish whether work survives a cross-panel interaction.

Node 24 ran 145 tests twice. **143 passed and 2 failed** both times. [The moment test](../../../test/moments.test.js#L105) searches upcoming dates for August 21, 2026. [The poller test](../../../test/poller.test.js#L10) expects a July 8 article inside a [30-day feed](../../../server/routes/feed.js#L17). Use a created future moment and a relative RSS date, plus explicit expired fixtures. These failures occur before the handoff and star assertions, so they do not show those actions are broken.

### Usability scorecard

My judgment on the observed flows, scored from 0 to 4. This is a baseline for revisiting the same tasks, independent of the July technical audit.

| Nielsen heuristic | Score | Evidence |
|---|---:|---|
| Visibility of status | 2 | Saves succeed while lists stay stale |
| Match with the user’s work | 3 | Delhi examples and the AVP brief are specific, the default prompt is generic |
| User control | 2 | Removable selections, fragile drafts |
| Consistency | 2 | Preview and copy diverge |
| Error prevention | 2 | Useful preflight, missing export warnings |
| Recognition | 2 | Advisor scope and offscreen destinations are easy to miss |
| Efficiency | 3 | Keyboard navigation, Ctrl/Cmd+Enter and reusable source context |
| Visual hierarchy | 2 | Strong identity, fragmented attention |
| Recovery | 2 | Some retry paths, no recovery for overwritten text |
| Help and documentation | 2 | Good setup detail with conflicting status and integration guidance |
| **Total** | **22/40** | **Start with trust in saved work and copied evidence.** |
