# EDMissions after the December review

The [December 19 review](../2026-12-19/README.md) includes the original laptop and phone views. These screenshots show the running local implementation with sample stories, tasks and research. The sample verdict is for testing the workflow.

![Research answer with source warnings and follow-up controls](answer.png)

| Workspace | Laptop, 1366 × 768 | Phone, 390 × 844 |
| --- | --- | --- |
| Research | [Start](research.png) · [Answer](answer.png) | [Research and notes](research-phone.png) |
| Campaigns | [Required inputs](campaigns.png) | [Campaign form](campaigns-phone.png) |
| Moments | [Upcoming dates](moments.png) | [Upcoming dates](moments-phone.png) |
| Data | [Public enrollment trend](data.png) | [Public enrollment trend](data-phone.png) |
| AVP Brief | | [Brief with a selected story](brief-phone.png) |

## Verification

Node 24 passed 148 tests. The [Chromium workflow suite](../../../scripts/check-dashboard.mjs) exercised delayed replies, retry, draft preservation, workbench saves and cancellation, the brief preview and print layout, campaign revisions, calendar planning, AI-off mode, Slate handoff restrictions and player controls. It also checked for horizontal overflow at 1024, 768, 390 and 320 pixels. See the [setup instructions](../../../README.md) to rerun it.

The suite uses an isolated database, simulated responses and a silent audio file. Live answer quality and music streaming still need a separate check. No production or student data was used.

## Usability check with Nazely

Ask whether SUNY Delhi should buy NYC subway ads for nursing. Let her choose how to get started. Observe whether she distinguishes the audiences, checks the sources and warnings, creates a follow-up and copies a recommendation into her usual workflow. Record time spent waiting for the answer separately. After a week, ask which output she reused and whether she came back for another decision.
