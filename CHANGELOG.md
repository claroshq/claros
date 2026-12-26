# Changelog

All notable changes to Claros are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Each release has a GitHub Release with the same notes and an upgrade section.

## [Unreleased]

## [0.23.0] - 2026-12-26

### Added

- `npx @claroshq/claros login-link <email>` prints a one-time sign-in link for an existing user of a Cloudflare Workers + D1 instance, valid for 10 minutes, for when no login mail arrives. The Docker install already had `claros login-link`.

### Fixed

- Login mail no longer depends on one product's transport. The link was sent only through the user's home product, so when that product had no transport (often "Default", with the transports set up on products added later) no mail went out while the page said it had. Claros now uses the transport of another product the user is a member of, one they own first.

## [0.22.0] - 2026-12-10

### Added

- Analytics counts delivered mail. `GET /v1/analytics/sending` returns `delivered` in `totals` and in each `per_flow` row: messages your provider reported as delivered through its webhook, each counted once. The Sent card shows it ("3 delivered, last 30 days") and Per flow has a Delivered column. Before, delivery events were stored and shown on the message, but Analytics never counted them, so a product with a working webhook and no open tracking looked as if nothing came back.
- Products have their own colors. A new product gets a color no other product uses (while the seven colors last), so two products no longer share the same dot in the product switcher. Settings, Products has a color picker on each row. The color is stored in the product's settings (`product_hue`); `GET /v1/products` returns `hue` and `PATCH /v1/products/:slug { hue }` changes it. Products created before this keep their current color until you change it.

### Fixed

- Analytics, Opens and clicks per day: with no opens or clicks the card said "No delivery events recorded yet", even when deliveries were coming in. It now says no opens or clicks were reported, and when deliveries are, that the webhook works and tracking has to be turned on for the sending domain.

## [0.21.0] - 2026-12-10

### Added

- Dashboard, Integrate: **Connect your app** asks one question, whether events come from your server or a web page. It then creates the matching key and shows it once inside ready code: Node and curl with a secret key, or the browser snippet with a publishable key limited to your site's origin. Before, you had to pick between three bare key buttons and paste the key into the code yourself. "Send a test event" is one button, and reuses the secret key just created.
- Dashboard, **Settings, API keys**: the keys table moved here from Integrate. Each kind (secret, publishable, admin) has a line saying where it goes and what it can do, next to its create button.
- Dashboard, **Getting started** (`/setup`): one page takes a new product from nothing to its first email, in five steps with their forms inline: choose how email leaves (with a test email), postal address, turn on the welcome emails (install and activate in one button), connect your app (creates the right key inside ready code) and send the first event. An AI provider is an optional sixth step. A new install opens on it; "Skip for now" goes to Home, which shows how many steps are left. The sidebar shows it under Setup with a step count until everything is done. It replaces the two checklists that disagreed, the setup mode on Home and the card on Flows; the business model templates moved to the empty Flows page.
- Resend transports set up their delivery webhook themselves. Adding a Resend transport with a Full access API key creates the webhook (`BASE_URL/webhooks/resend/<product id>`) in your Resend account, or reuses one already pointing there, and stores its signing secret. Before, you had to guess the URL and paste the secret into a field with no explanation. With a Sending access key the transport is still saved and its card shows the URL, the events and a field for the secret. Transport responses carry `webhook { url, events, status }`; `POST /v1/settings/transports/:id/webhook/register` retries the setup, and removing a transport deletes the webhook Claros made.
- Send now for approved messages: `POST /v1/messages/:id/send-now` clears the deferral of an approved message, marks it (`status_reason` `send_now`) and drains it at once. The drain skips the send window and the frequency cap for it; suppression, topic consent, the send-time exit check and the transport policy still apply. A message no longer approved answers `409`. Back to review clears the mark.
- Dashboard, Approvals > Approved: the same list and preview workspace as To review. Click a message to read the email as it will be sent, with its context. **Send now** is the main action; **Back to review** and **Cancel send** (which asks first) are under the ⋯ menu. `j`/`k` move.

### Fixed

- The library list gives the welcome flow's `trigger` as `signed_up`. It said `signed_up event`, and the dashboard showed "a signed_up event event".
- A product with two Resend transports only accepted delivery events signed with the oldest one's secret. Events now verify against any active Resend transport of the product.
- `PATCH /v1/settings/transports/:id` on a Resend transport keeps stored credentials it is not given, so a webhook secret can be added without sending the API key again.
- Dashboard, Approvals: the To review count drops as soon as a draft is approved or rejected, instead of after the 5 second undo window, and Approved updates when the approval reaches the server. A decision still inside the undo window when the page reloads or closes is sent with `keepalive`, so the browser no longer cancels it, and the reloaded page hides it until the server has applied it; before, the draft showed again after a reload and went away only after a few refreshes. Switching views lists the queue again only after the decision was applied.
- The Approved waiting line reads "in 1 hour" and "in 45 minutes" instead of "in 1 hours" and "in 0 hours".

### Changed

- Dashboard, Approvals: one type hierarchy across the review and Approved panes: the subject as a heading, the recipient line, notes and notices in the small size.

## [0.20.1] - 2026-12-10

### Added

- Dashboard, Settings > Transports: each transport has an **Edit** button. Name, From, Reply-To and daily limit can be changed in place (an emptied optional field is cleared); the provider stays fixed. Credential fields start empty: left empty, the stored credentials are kept; filled in, they replace the stored ones as a whole (SMTP needs the host and port again). Before, the API had `PATCH /v1/settings/transports/:id` but the dashboard offered only Add and Remove.

## [0.20.0] - 2026-12-08

### Added

- `settings.brain.draft_traits` (config as code): up to 20 contact trait keys the drafting model and the value gate see under CONTACT, for example a plan name or the feature a contact uses most. Before, custom traits reached conditions and `{{traits.x}}` but never the model, and the CONTACT `Plan:` line stayed empty for every ingested contact, because ingest stores the `plan` trait as the payment status (shown as `Payment:`). Strings, numbers and booleans are shown, each value cut to 200 characters. Capability `draft_traits`.

### Changed

- Dashboard, Home: **Needs you** no longer lists people who moved to at_risk this week. It had no action that cleared it, so on an active product it never went away and kept **Nothing needs you** from showing. The week's lifecycle movement, at_risk included, stays on the Lifecycle card in the side column.

## [0.19.6] - 2026-12-07

### Changed

- The README links to claros.org, the website and docs, in its first paragraph.

## [0.19.5] - 2026-12-04

### Fixed

- Revise a draft (an instruction with **Regenerate** in Approvals, `POST /v1/messages/:id/regenerate` or the MCP `regenerate_message` tool): the instruction now reaches the draft. Since 0.10.0 the job that drafts a message right away dropped it, so the brain wrote a new draft from scratch, ran the value gate, and usually came back with the same draft. Only a revision that the periodic content tick picked up first was applied.

### Changed

- Daily digest: a failed job attempt that Claros runs again is no longer listed as an error. Such attempts are recorded as `job_retried` warnings and summed under **Retried automatically**; **Failed jobs** counts only jobs that failed on their last attempt, and dead letters. A digest with nothing else to report is not sent. Before, a short D1 connection failure that the next attempt got past showed as an error and a failed job.

## [0.19.4] - 2026-12-04

### Fixed

- Drafts no longer fail because the LLM wrote text around its JSON answer ("LLM returned invalid JSON"), which happened with Claude, mostly on `choose` steps. Claude is now given a strict JSON schema for the decide, choose, draft, opening line and value check calls. For every provider, text or a code fence around the JSON is ignored, and an answer that still cannot be used is sent back to the model once with what was wrong.
- Approvals, Needs attention: an unusable AI answer is explained in plain words, with the technical error under **Technical details**.

## [0.19.3] - 2026-12-03

### Fixed

- Dark mode: a panel with a light background in the message body turns dark in every template that has a dark design, stored copies included. Before, it stayed white under light text and could not be read.
- Dark mode: in the built-in templates, a button in a brand color keeps its own colors instead of turning white, and near-black buttons become gray instead of white. Copies of a built-in template saved earlier keep their button rules: replace their `.email-content a` and `.email-content a.email-button` dark rules with those of the built-in template to get the same.

## [0.19.2] - 2026-12-03

### Changed

- Fewer alert emails for failures that fix themselves. A failed job alerts only when its last attempt fails (earlier attempts are still recorded on Health and in the digest). A short D1 connection failure while storing events alerts only from the third one for a product in 15 minutes.

### Fixed

- D1: after a short connection failure ("Network connection lost"), storing an event and claiming webhook deliveries are tried again up to twice. A retried event is never stored twice.
- Alerts for failed jobs say why the job failed. A failed database query was reported only as "Failed query" with its SQL, without the reason the database gave. The reason now comes first in the alert, its email subject and the Health page, and failures with different reasons are separate alerts.
- Postgres: the server creates the current monthly partitions of the events table when it starts, and `scripts/migrate.sh` creates them after migrating. The migrations only create partitions up to December 2026, so from January 2027 a new install would have rejected events until the maintenance job first ran (up to 15 minutes).

## [0.19.1] - 2026-11-30

### Fixed

- Template studio: a working copy from earlier in the browser tab no longer hides an updated template. The studio kept the template's HTML from when you opened it and, after a Claros upgrade changed a built-in template (Banner in 0.19.0), showed that old version flagged "Unsaved changes", while the Templates page showed the new one. A working copy with no applied change now always follows the saved template (the chat, name and width are kept). One with changes is still restored, with a note when the saved template changed since.

## [0.19.0] - 2026-11-30

### Added

- Templates and the template studio show the light or the dark design of a template. A **Light** / **Dark** switch on the Templates page and in the studio's preview bar picks the design; it starts in the dashboard's theme. Previews used to follow the operating system's color mode, so a dashboard in the light theme on a computer in dark mode showed dark emails. A template without a dark design (no `@media (prefers-color-scheme: dark)` block) is tagged **Light only** on its card, the client checks note it (`no_dark_mode`), and the studio offers **Add dark mode** for it.
- The studio assistant knows which design you are looking at: with Dark selected, a request about what you see changes the dark design and leaves the light one alone. It also keeps the two designs in step when it adds or changes a color. `POST /v1/layouts/assist` takes an optional `color_scheme` (`light`, `dark`); `GET /v1/layouts` and `GET /v1/layouts/:ref` return `dark_mode` per template.
- Template placeholder `{{accent_deep}}`: the accent color mixed with black, for bands and backgrounds in the dark design.

### Fixed

- Dark design of every built-in template: links in the message body kept their light-design blue (`#2563eb`), which is hard to read on a dark surface, and buttons stayed near-black on a dark card. In dark mode, body links are now light blue, buttons light with dark text, and quotes, code blocks and rules use dark-surface colors. Classic and Wide also lose the light line above the footer in dark mode. The light design is unchanged: only the `@media (prefers-color-scheme: dark)` block of each template changed, plus an `email-button` class on button links in narrow templates (wide templates already had it). Custom templates are not changed; to get the same, open one in the studio, switch to Dark and ask for readable links and buttons.
- Banner template in dark mode: the header band stayed in the light accent tint while the logo swapped to its dark-mode version, so a light logo sat on a light band. The band now takes `{{accent_deep}}` in the dark design. The light design is unchanged. Custom templates saved from Banner keep the old band; open them in the studio, switch to Dark and ask for a dark header band.
- Dashboard: text no longer runs out of its card. A long template name in the Details card of a sent message ran past the card's edge; long values there, on the person page, template cards, knowledge base, webhooks, Integrate and settings summaries are now cut with an ellipsis, and long words in titles and notes wrap. Every text the dashboard cuts with an ellipsis shows its full text as a tooltip on hover.

## [0.18.0] - 2026-11-29

### Added

- Drafting slows down when the LLM provider struggles. On a rate limit (429), a server error (5xx) or a network failure, Claros stops the batch instead of sending the rest of it to the provider, pauses the product's drafting for 5 minutes, then 10, 20, 40 and 60 for each pause in a row, and resumes on its own; the first successful call resets it. A `Retry-After` from the provider is honoured: a short one is waited out inside the call, a longer one sets the pause. Messages waiting out a pause go back in line with `status_reason` `llm_backoff: until <time>; <error>` and keep their retries, so a provider outage no longer turns drafts into failures. Approvals shows how many drafts wait and until when. Migration: two columns on `tenants` (`llm_paused_until`, `llm_backoff_step`).
- Needs attention groups failed messages by where they stopped (drafting or sending) and by reason, says what to do and links the settings page that usually fixes it, with **Retry all** and **Dismiss all** per group and **Retry** and **Dismiss** per message. Recipients link to their profile.
- `POST /v1/messages/:id/dismiss` also takes a `failed` message (to `cancelled`, reason `dismissed`), so a failure that needs no retry leaves Needs attention. `POST /v1/messages/:id/retry` clears the message's `status_reason`.

### Changed

- The drafter knows common email practice out of the box. The draft prompt has a short list of email defaults: subjects in sentence case (the model could return an all-lowercase subject), under about 50 characters, without the reader's name, a fake "Re:" or fake urgency; bodies with one point and at most one call to action, short paragraphs, descriptive link text and no leftover placeholders such as `[Name]`. They are defaults: a step instruction, `settings.brain.guidelines` or a writing rule in `settings.brain.text_rules` wins where it says otherwise. Revisions use the same prompt. No API or config change. See [Flows](docs/guide/FLOWS.md#email-defaults).

### Fixed

- D1: applying config no longer depends on the number of columns in `tenants` (the guard that aborts a stale apply named them by count).
- Needs attention says why a message failed and lets you clear it. A message whose drafting kept failing on a temporary LLM error (rate limit, provider outage, unreadable output) used to fail after its retries with no reason, showed "Send failed permanently after retries." although nothing was ever sent, and could not be retried or removed. Each failed attempt now notes its error, and the message fails as `generation_failed: No draft after 4 attempts. Last error: ...`, which can be retried. A send the transport never confirmed fails with `status_reason` `send_stuck: ...`. A migration marks earlier failures of this kind (failed, never drafted, no reason) as drafting failures, so they can be retried or dismissed too.
- Needs attention shows the recorded reason of a failed send (`provider_error: ...`, `transport_policy`) instead of the AI's reason for writing the email, and lists every failed message: it used to stop at the first 50.

## [0.17.0] - 2026-11-28

### Added

- Approvals: a person card for the recipient. Hover or click their name above the draft or under Details (or press `p`) to see who the draft is going to without leaving the queue: name, email, company, lifecycle state, engagement and payment status, first and last seen, suppression, the flows they are in, the team's latest notes, a few properties and their most recent timeline (events, state changes and mail, with the draft under review marked), with a link to the full profile. Dashboard only; it reads the existing contact, timeline and notes endpoints.
- Approvals has a Refresh button in its header. It refetches the review queue, Approved and Needs attention lists and the LLM budget notice in one go, and its icon turns while it runs. Drafts you just approved or rejected stay hidden during their undo window.

### Fixed

- Double-click protection across the dashboard. The second click of a double click on any button is dropped before it reaches the page, so a double click on Approve or Reject no longer decides the next draft in the queue too, and a save, create or send button cannot fire twice before it shows as busy. Keyboard activation is not affected. Previous and next (pagination, draft navigation) and moving a flow step keep accepting quick repeated clicks. In Approvals, holding down `a`, `r` or `z` no longer repeats the decision or undo draft after draft; `j` and `k` still repeat.

## [0.16.0] - 2026-11-28

### Added

- Analytics sink in the dashboard: Settings, Webhooks has an Analytics sink section to connect, edit and remove the product's sink (StatsRaven or Webhook) and read its deliveries, without a config document. The form explains each sink in a sentence, names the secret after the sink (StatsRaven: ingest token; Webhook: optional signing secret) and never shows it back: an empty field keeps the stored one. Members see the sink and that it is set in Config as code. New API for owners and admin keys with the `config` scope: `GET`, `PUT` and `DELETE /v1/analytics-sink` (`GET` also for members). A write is a config apply of `settings.analytics` with the same validation, encryption (`503` without `ENCRYPTION_KEY`) and `config_version` bump, so a config document that sets `settings.analytics` still replaces it on its next apply. `GET /v1/webhooks` now also gives the analytics sink's `sink` (`null` for webhooks), and `GET /v1/capabilities` lists `analytics_sink_api`. Same on Postgres and D1; no migration. See [Webhooks](docs/guide/WEBHOOKS.md#setting-the-sink-in-the-dashboard-or-the-api).

### Changed

- Dashboard Approvals screen redesigned as one workspace sized to the window: the queue and the draft scroll on their own, and the toolbar with Approve, Reject, Edit, Revise and More (each with its key) sits above the draft instead of below the preview and every disclosure. Why the AI wrote the draft, the choose step, details, the drafted version and context data sit beside the preview (below it in a narrow window). After approve or reject the next draft opens instead of the first, and the decision can be undone for five seconds (Undo or `z`). Approved and Needs attention are tabs with counts instead of collapsed sections under the queue. The empty queue lists the flows that require approval and links to approved and failed messages. Bulk reject asks for confirmation. Dashboard only; no API change.

### Upgrade

No migrations. New API only (`/v1/analytics-sink`); nothing existing changes. Upgrade as usual; a rollback to 0.15.0 is safe.

## [0.15.0] - 2026-11-28

### Fixed

- Ingestion: a `/v1/batch` item that cannot be stored (a database error) now answers `503` with `success: false`, so the sender retries the batch; with `messageId` set nothing is stored twice. Before, the batch answered `200` with the failure only in `errors[]`, and a sender that checks the status alone treated the event as delivered: a `signed_up` was lost and its Welcome flow never started. Invalid items still answer `200` with `errors[]`. Every item that was not stored is recorded on the Health page (`ingest_failed`). See [Ingestion](docs/guide/INGESTION.md).
- Conditions see the reserved traits `payment_status`, `email`, `name` and `company`. Ingest stores these in their own columns and conditions read only the other traits, so every condition on `payment_status` saw it as absent: an exit such as `payment_status neq past_due` was true for every contact and ended the flow before its first step.
- A drafted message whose flow exit has been met is cancelled instead of sent (`cancelled`, reason `exit_met`). Exits were checked between steps only, so a message waiting for approval or the send window still went out after, for example, the user reactivated their subscription.
- A step skipped by its condition no longer resets the next step's delay to the time the contact entered the flow. The delay now counts from the last message the run created. With one step per audience (for example a founding-price and a regular dunning mail at each point), the second and third mail of one audience went out on the same day.
- The drafting prompts call the contact's most frequent events what they are. They were labelled "features used", so `payment_failed` read as a feature and the value gate judged a draft against it.

### Changed

- The value gate no longer holds a draft silently. In a flow that needs approval, a draft the gate objects to still reaches the queue, with the objection shown above it (`status_reason` `value_gate: ...`). In a flow that sends on its own, a held draft (`value_gated`) is listed under Needs attention on the Approvals screen, with Send to review (`POST /v1/messages/:id/release`) and Dismiss (`POST /v1/messages/:id/dismiss`). See [Approvals](docs/guide/APPROVALS.md#value-gate-and-llm-budget-v08).

## [0.14.0] - 2026-11-28

### Fixed

- Drafting, deciding, flow compiles and assessments work again with Claude as the LLM. Anthropic's OpenAI-compatible endpoint now answers `response_format: { type: "json_object" }` with a 400 (`Input should be 'json_schema'`), which failed every generation with `generation_failed: ... LLM provider returned 400`. Claros no longer sends `response_format` to an `anthropic.com` base URL, and any other endpoint that rejects it gets the request once more without it. Messages that failed this way can be retried from Needs attention.

### Changed

- Analytics sink: every event with a user now carries `traits` with the contact's known `email`, `name`, `company` and `plan` (from the `plan` property), so StatsRaven and other tools can name people who only meet the product through email. Unknown or blank values are left out, never sent empty. See [Webhooks](docs/guide/WEBHOOKS.md#analytics-sink).
- Dashboard: the user menu matches its trigger. Its header repeats the avatar and email, rows line up under it, and the theme is one row with a compact Light, System and Dark switch instead of a labelled block. Opening the menu with the pointer no longer highlights Settings, and the focus ring on a theme choice shows only while the keyboard drives the menu.

## [0.13.3] - 2026-11-27

### Upgrade

No migrations and no API change: the release only changes the dashboard. Upgrade as usual; a rollback to 0.13.2 is safe.

### Changed

- Dashboard: Lifecycle sits on cards. The retention grid is one card whose footer carries the "pick a cell" hint and the threshold note (the dashed hint box is gone), the selected cell opens a card under it, and Movement's chart and two tables are cards like Analytics. Empty grid cells are a dashed outline instead of a dark well.
- Dashboard: the Knowledge Base list has a category rail with counts (a chip row on narrow screens) and a search over title, text, tags and category; both stay in the URL. Previews read as plain text (markdown and HTML syntax stripped), category headings read as words (`feature_edu` shows as "Feature edu", with the key beside it), pinned is a pin icon and dates are relative. Retry failed embeddings moves into the failure note and shows only when an entry failed. No API change, no migration.

## [0.13.2] - 2026-11-27

### Upgrade

No migrations and no API change: the release only changes the dashboard. Upgrade as usual; a rollback to 0.13.1 is safe.

### Changed

- Dashboard: the sidebar footer is a user menu. It opens upward with Settings, Documentation (claros.org, new tab), the theme (light, system, dark) and Log out; Settings moves there from the nav. Keyboard: arrows, Home, End, Enter, Escape.
- Dashboard: the type scale steps down one notch (body and table cells 14px on a 20px line, page titles 28px) and the vertical rhythm tightens (36px controls, ~44px table rows, 36px nav items, less space between sections). Flow names in the list are medium weight. No API change, no migration.
- Dashboard: the People table fits its width and never scrolls sideways. Name and email truncate instead of stretching the table; the Email column shows from 1536px and below that the email sits under the name; Depth and Payment show from 1280px, Last seen from 640px. No API change, no migration.

## [0.13.1] - 2026-11-27

### Upgrade

No migrations and no API change: the release only changes the dashboard. Upgrade as usual; a rollback to 0.13.0 is safe.

### Changed

- Dashboard: one named type scale (`text-micro`, `caption`, `small`, `body`, `lead`, `title`, `heading`, `headline`, `display`, `page`) replaces about 900 hard-coded pixel sizes, so type is tuned in one place (BRAND.md section 4). It walks back 0.13.0's second pass, which read as bold and oversized: body text is 15px at weight 400 with antialiasing again, page titles 32px, record titles 28px. The wider 1440px column, the darker text colors and the table fixes stay.

## [0.13.0] - 2026-11-27

### Upgrade

No migrations and no API change: the release only changes the dashboard. Upgrade as usual; a rollback to 0.12.0 is safe.

### Changed

- Dashboard: a visual revision of the light theme and of type and spacing in both themes. The canvas is now a cool grey with white cards (a 1px edge and a hairline contact shadow) and a white sidebar split off by a 1px rule, so cards, chrome and content separate; before, cards sat at 1.02:1 against a near-white page. Text is darker and heavier (secondary text from 7.4:1 to 11.8:1 on cards, body weight 450) and the type scale moved up two steps (body and table cells 16px, page titles 40px, micro labels 12px); the content column widens from 1152px to 1440px. Cards are named in sentence case instead of uppercase micro labels; Home and Analytics metrics are 40px tabular numbers with sans captions. Spacing is wider (40px between sections) and controls are 40px tall. Tables, the approval queue and knowledge base groups sit in cards; the sidebar groups its items under Build, Monitor and Setup. Home's recent activity folds a run of knowledge base edits into one row with the titles listed. The brand lockup is unchanged. No API change, no migration.

### Fixed

- Dashboard: row hover on cards was invisible (white on white); rows now take a hover wash. Dark theme timestamps on cards measured 4.26:1 and now pass 4.5:1.

## [0.12.0] - 2026-11-27

### Upgrade

No migrations and no API change: the release only changes the dashboard. Upgrade as usual; a rollback to 0.11.0 is safe.

### Added

- Dashboard: **Connect your AI** (`/connect-ai`, in the sidebar under Integrate) sets up the [MCP server](docs/guide/MCP.md) without leaving the dashboard: create an admin key with the `messages` and `contacts:read` scopes (optionally `config`), then copy a ready snippet for Claude Code, Claude Desktop, Cursor, VS Code or any Streamable HTTP client with this instance's `/v1/mcp` address and the new key filled in. It lists prompts with the tools they call and the admin keys that can review, with when each was last used. No API change.

### Changed

- Dashboard, Home: the overview keeps the same layout whatever needs attention (before, any attention item hid the numbers and the active flows). **Needs you** lists approvals with the first three drafts inline, failures, compile errors, ingestion gaps and deliverability and at_risk signals, or one line when nothing does. Below it: the last 7 days (sent with the change from the week before, opens, people who joined, events in 24 hours, with 14-day trend lines), recent activity (sent mail, people who joined and knowledge base edits by time), active flows with their sent, opened and waiting counts, lifecycle states with the week's net movement, the knowledge base, an MCP setup card, and the tip of the day. Every number comes from existing endpoints; no API change, no migration.

### Fixed

- Dashboard, Home: the community link pointed to `claros.org/community`, which does not exist; it now opens GitHub Discussions.

## [0.11.0] - 2026-11-27

### Upgrade

Two migrations run with the normal upgrade: `0036_contact_name_lock` (Postgres) and `0016_contact_name_lock` (D1). They only add the nullable column `contacts.name_locked_at`; no backfill and nothing else to do. A rollback to 0.10.0 leaves the column unused, and names edited in the dashboard are then overwritten by the next identify again. The API changes are additive.

### Added

- Dashboard, person page: edit a person's name (the pencil next to it). An edited name is locked: identify calls from your app no longer change it, and the page says so with **Use the name from your app**, which clears the lock so the next identify that sends a name sets it again. API: `PUT /v1/contacts/:id/name` `{"name": "..."}` (at most 200 characters) and `DELETE /v1/contacts/:id/name`, member session only; `GET /v1/contacts/:id` returns `name_locked_at`. Email, company and plan stay identify-only. Migrations `0036_contact_name_lock` (Postgres) and `0016_contact_name_lock` (D1) add the nullable column `contacts.name_locked_at`.

### Changed

- Dashboard, person page: Profile and Properties move from the right column to the main column, above the timeline, in two columns; the right column keeps what you act on (notes, topics, flows, actions). Properties show the first ten with **Show all**, objects and arrays last, each on its own row.

## [0.10.0] - 2026-11-27

### Upgrade

Two migrations run with the normal upgrade: `0035_message_revisions` (Postgres) and `0015_message_revisions` (D1). They only add the nullable columns `lifecycle_messages.revision_request` and `revisions`; no backfill and nothing else to do. A rollback to 0.9.0 leaves the columns unused. The API changes are additive.

### Added

- Dashboard, Sent Mail: a **Refresh** button re-reads the log without reloading the page. Messages are grouped by the day they were sent, with readable day headings (Today, Yesterday, the weekday within the last week, then the date), and the time column shows the time of day. Messages without a send time (failed, suppressed, still sending) are grouped under **Not sent**.
- API: `GET /v1/sent-log?page=<n>` returns a numbered page (1-based, `limit` rows) with `page`, `page_size` and `total` (the count for the same filters). Without `page` the cursor response (`after`, `next_cursor`) is unchanged. Same on Postgres and D1; no migration.
- API: `GET /v1/sent-log/:id` returns `preview_html`, the body in the email template as the recipient's client showed it (brand, eyebrow, preheader, footer, links tagged by `link_tracking`), and `preheader`, the step's inbox preview line. The template and brand are their current versions and the unsubscribe link is a placeholder. Same on Postgres and D1; no migration.
- Approvals: revise a draft with AI. `POST /v1/messages/:id/regenerate` takes `instruction` (reviewer feedback, at most 2,000 characters): the content worker rewrites the current draft to apply it, with the product's usual drafting context and rules (named links and the link allowlist, writing rules, knowledge base, context data, language), keeps the action type, skips decide and the value gate, and returns the revised draft to `pending_approval`. Every instruction is kept on the message (`revisions`, with who asked and when; `revision_request` while it is being applied). New `GET /v1/messages/:id` returns one message in any status. The MCP tool `regenerate_message` takes `instruction` too, and `get_message` returns `revisions`. Dashboard: **Revise with AI** under the draft is a chat with the drafter (Enter sends, the draft stays on screen while it is rewritten, `/` focuses it); redraft from scratch, forcing an action type and exclude person moved under **More**. Migrations `0035_message_revisions` (Postgres) and `0015_message_revisions` (D1) add the nullable columns `lifecycle_messages.revision_request` and `revisions`. See [Approvals](docs/guide/APPROVALS.md).

### Changed

- Dashboard, Sent Mail message page: the mail comes first and is shown as received, in the email template, at its full height (it showed the bare body before, unlike the Approvals preview), with the subject, recipient, send time and preview line above it. Plain text and HTML source are tabs next to it. Details (recipient, person, flow and step, template or AI draft, created and sent times), the delivery timeline and the AI's reasoning move to a side column.
- Dashboard, Sent Mail: numbered pages (Previous, page numbers, Next, and "1-50 of 312 messages") replace **Load more**. The page is in the URL (`/sent?page=3`), so going back from a message returns to the same page; changing a filter starts at page 1.

### Fixed

- Dashboard, Sent Mail: messages without a send time after the first 50 rows could not be reached with **Load more** (the cursor stopped at them). Numbered pages reach every row.
- Person page: long property values (for example a `topics` object from identify) wrap inside the Properties card instead of running past it; object and array properties show as indented JSON.

## [0.9.0] - 2026-11-27

### Added

- MCP server: `POST /v1/mcp`, a [Model Context Protocol](https://modelcontextprotocol.io) endpoint for working a product's approval queue from Claude Code, Claude Desktop or another MCP client. Connect with a product admin key (`Authorization: Bearer clr_ak_...`), for example `claude mcp add --transport http claros https://<host>/v1/mcp --header "Authorization: Bearer clr_ak_..."`. Fifteen tools, shown according to the key's scopes: `queue_summary`, `list_pending_approvals`, `get_message`, `approve_messages`, `reject_messages`, `edit_message`, `regenerate_message`, `cancel_message`, `unapprove_message`, `exclude_contact` (scope `messages`); `get_contact`, `get_contact_timeline` (`contacts:read`); `list_flows`, `pause_flow`, `resume_flow` (`config`). The tools run the same code as the HTTP routes: a message that already moved on comes back as a `conflict` outcome with its current status, approvals and edits record `api_key:<key id>`, and an approved message is sent by the normal drain with every send check (send window, throttle, suppression). Nothing is sent, configured or deleted through it, and the LLM never runs in it. Session cookies, ingestion keys and instance keys answer `401`; `X-Claros-Product` is ignored. Streamable HTTP, stateless, JSON responses; one log line per call without arguments. `GET /v1/capabilities` lists `mcp`. Same on Postgres and D1; no new dependency, no migration. `scripts/mcp-smoke.mjs` checks a running instance. See [MCP server](docs/guide/MCP.md).

### Changed

- Lifecycle: the API returns `gone_quiet` instead of `churned` wherever it returns a lifecycle state: `lifecycle_state` in `GET /v1/contacts`, `GET /v1/contacts/:id` and the retention-grid contacts, `from_state`/`to_state` in the contact timeline and lifecycle analytics, `distribution` and `per_state` in `GET /v1/analytics/lifecycle`, and the state counts of `POST /v1/import/lifecycle`. The state was deprecated under this name in 0.8.14. Integrations that compare a state with `"churned"` must compare with `"gone_quiet"`. `churned` and `churned_days` are still accepted as input and mean the same state and threshold, so flows and config written with them keep working. The AI drafting context names the state `gone_quiet` too. The database keeps storing `churned` (no migration; see DECISIONS.md 2026-11-27), so an upgrade and a rollback change no data. Same on Postgres and D1. See [Activity and lifecycle states](docs/guide/CONCEPTS.md#activity-and-lifecycle-states).

## [0.8.15] - 2026-11-27

### Fixed

- Dashboard: the sidebar product switcher lines up with the logo and the navigation (dot on the same axis as the mark and the nav icons) and has a subtle border so it reads as a select. No migrations.

## [0.8.14] - 2026-11-27

### Added

- Lifecycle: `gone_quiet` is the new name of the `churned` state, and `gone_quiet_days` the new name of `churned_days`. The state means no product activity for that many days; it says nothing about billing, and a paying customer can be in it, which "churned" did not convey. `gone_quiet` is accepted wherever a state is given (flow trigger `from`/`to`, segment `lifecycle_states`, `lifecycle_state`, `lifecycle_state_not`, `lifecycle_state_change` exits, `GET /v1/contacts?lifecycle_state=`) and means the same state; `gone_quiet_days` wins over `churned_days`, and giving both with different values is a config error. The dashboard shows `gone_quiet` everywhere, with a tooltip on the state badge. Stored and returned values are still `churned` in this release. Same on Postgres and D1; no migration. See [Activity and lifecycle states](docs/guide/CONCEPTS.md#activity-and-lifecycle-states).
- Branding: a dark-mode logo. A logo with dark parts (a black or navy wordmark) gets lost on a dark background even when transparent. Settings → Branding now makes a dark-mode version of a transparent logo that is hard to read on dark: every part with less than 3:1 contrast against a dark background has its lightness inverted (black becomes off-white, dark green pale green), colors that already read on dark stay, and both versions are previewed on light and dark before upload. **Prepare for dark mode** does the same for a logo uploaded earlier, and **Upload dark version** takes your own file. In mail, `{{logo}}` renders both images and a `<head>` style block swaps them in dark mode for Apple Mail and Outlook (macOS, iOS, Outlook.com); Gmail and Outlook on Windows show the logo. API: `GET`/`POST`/`DELETE /v1/settings/brand/logo-dark`, public `/brand/logo-dark` and `/brand/:slug/logo-dark`, and `brand.logo_dark_url` in the tenant settings and config documents. Without a dark-mode logo, mail is unchanged byte for byte. Same on Postgres and D1; the image is a second row in `brand_assets`, no migration. See [Dark-mode logo](docs/guide/INSTALLATION.md#dark-mode-logo).

### Changed

- Dashboard: the sidebar product switcher is a quiet one-line select: a color dot and the product name, no monogram tile or host line (the host shows on hover). Each product keeps its dot color across renames.

### Deprecated

- The lifecycle state name `churned` and the setting `churned_days`. From the next minor release the API returns `gone_quiet` in `lifecycle_state`, transitions, analytics and imports; check integrations that compare `lifecycle_state` with `"churned"`. `churned` and `churned_days` stay accepted as input.

### Fixed

- CLI: `claros deploy` and `claros upgrade` run from a repository checkout always ship the current build (`npm run build`), never an `assets/` folder left over from an earlier `npm pack`, which could deploy an older Worker and dashboard under the new version number. A published package refuses assets stamped for another version.

## [0.8.13] - 2026-11-27

### Added

- Branding: a logo on a solid white or light background no longer has to show as a light box in dark mode. When you pick such a PNG or JPEG in Settings → Branding, the dashboard detects the background, makes it transparent (the area connected to the image edge and, by default, the same color inside the logo such as the holes in letters, with the anti-aliased edges un-mixed so no halo remains) and shows the result on a light and a dark background before uploading it as PNG. You can turn either part off or upload the original. The panel also says when parts of the logo are too dark to read on a dark background. The current logo is now previewed on both backgrounds too. Dashboard only; no API change, no migration. See [Brand logo](docs/guide/INSTALLATION.md#brand-logo).

## [0.8.12] - 2026-11-27

### Added

- People: an A-Z bar, sortable columns, a payment status filter and a date filter. The A-Z bar keeps the names starting with one letter (`#` for anything else) and greys out letters with nobody under the other filters. **Name**, **Joined** and **Last seen** sort from the table header, both ways; the list starts with the latest joined. The date filter works on Joined (first seen, else added) or Last seen, with presets and a custom range. A new **Joined** column shows the date. Search, filters, letter and sort live in the page address, so a view can be bookmarked and shared. `GET /v1/contacts` adds `sort` (`created`, `name`, `joined`, `last_seen`) and `order`, `payment_status`, `letter`, `joined_after`/`joined_before` and `last_seen_after`/`last_seen_before`; each row adds `first_seen_at`, and the first page adds `letters` (matches per initial). Without the new parameters the answer is unchanged, and cursors issued before this release still page the default order. Same on Postgres and D1; no migration. See [How do I find, filter and sort people?](docs/guide/FAQ.md#how-do-i-find-filter-and-sort-people).
- Knowledge base import in the dashboard: **Knowledge Base**, **Import** (`/kb/import`). Drop or pick files, or paste text: Markdown (one entry per file, the first `#` heading or front matter `title` as the title, long files split at `##` headings), text, CSV with a header row (`title`, `content`, optional `external_key`, `category`, `tags`, `pinned`, `active`; other columns kept in `data`), JSONL or JSON. The page explains each format and offers example files, lists rows it cannot import with their file and row, runs a dry run that shows how many entries would be new, updated, unchanged or kept because they were edited in Claros (with an option to overwrite those), then imports in batches and reports the result. It also shows the API and CLI commands for importing from your own system. Uses the existing `POST /v1/kb/import`; no API change, no migration. See [Knowledge base import](docs/guide/KB.md#import).
- Lifecycle: an **All users / Paid / Free** switch next to the Retention grid and Movement tabs, because paying and free users move through the lifecycle differently. The grid, the cell detail and its trend, and Movement (daily transitions, entries and exits per state, most frequent transitions) show only the chosen group. Paid is `payment_status` `paid` or `past_due`, the same set as the grid's `paying` count; free is every other value. The split uses each contact's payment status today, so Movement under Paid shows the transitions of contacts who pay now. The choice is kept in the URL (`?audience=`) and carried to People by **Show users**. Flows created from a cell still target the whole cell. API: optional `audience=all|paid|free` (default `all`) on `GET /v1/analytics/lifecycle` (the response adds `audience`), `GET /v1/analytics/retention-grid/:tenure/:recency/contacts` and `GET /v1/contacts`. Same on Postgres and D1; no migration.

### Changed

- Knowledge base: the list is grouped by category, with a header and count per category and pinned entries first in each. Rows are quieter: the embedding badge shows only for entries that are embedding, failed or not embedded (never for the normal "embedded" state, and not at all when no embedding provider is set, since the page note says so once), the content type shows only when it is not markdown, tags are plain text capped at four with a +N, and the preview is narrower. Dashboard only; no API change, no migration.
- Dashboard: the sidebar is ordered by daily use instead of setup order. Home and Approvals come first, then Flows, Templates and Knowledge Base, then People, Lifecycle, Sent Mail and Analytics, with Integrate and Settings at the bottom; thin dividers separate the groups. Approvals shows how many messages wait for review ("50+" past one page), refreshed every 30 seconds and right after approve, reject or unapprove. No API change.
- Docs: the README covers what shipped in 0.8.4 to 0.8.11 (flow editor, templates per flow, branding and language, AI guardrails, the person page, history import) and the full dashboard navigation, with new screenshots of Home, the flow editor, Approvals and the retention grid. `scripts/seed-screenshots.mjs` reads `SEED_NOW` to date its history relative to another day.

### Fixed

- Integrate page: a key created from the API keys card (admin keys in particular) is shown in that card and scrolled into view. It appeared only at the top of the page, out of sight, and is shown just once.
- Docs: the `kb` admin key scope lists `POST /v1/kb/import`, which it has covered since v0.8.
- People: the header shows how many contacts there are (or how many match the search and filters) instead of the rows loaded so far, which read "50+ contacts" for any list longer than one page. `GET /v1/contacts` adds `total` to the first page (no `after`): the number of contacts matching the filters and search across all pages. Same on Postgres and D1; no migration.

## [0.8.11] - 2026-11-26

### Added

- History import of events and lifecycle state, for products that move to Claros with users who already have a history. `POST /v1/import/events` stores track events with their original timestamps (JSON array or JSONL, up to 2,000 per request, `?dry_run=1`); `id` is stored as the `messageId`, so an event that arrives both live and from the import is stored once. A contact missing by `external_id` is created. `POST /v1/import/lifecycle` then recomputes each contact's lifecycle state, `first_seen_at`, `last_seen_at`, `activated_at` and engagement counters by replaying its events under the product's lifecycle settings, the same rules live ingest and the scan apply (paged, `?dry_run=1` reports the states before and after, the retention grid, the time transitions due within `?forecast_days=` and how many contacts each segment-triggered flow would match). Neither sends mail, enrolls, queues a job or fires a webhook, and the recompute leaves no transition for the next scan to make, so a lifecycle-transition flow such as a win back does not fire for imported history. Replayed transitions are stored with `metadata` `{"source": "import"}`. CLI: `claros import events <file>` and `claros import lifecycle [--dry-run]`. New admin key scope `events`; `GET /v1/capabilities` lists `event_history_import`. Same behaviour on Postgres and D1; no migration. See [Importing history](docs/guide/IMPORT.md).

## [0.8.10] - 2026-11-25

### Added

- Email template per flow: a flow can send in its own template instead of the product's. Flow editor, Delivery settings, **Email template**; `email_template` on `POST/PATCH /v1/flows` and in config documents (a built-in key or the id of one of the product's templates; `null` is the product default). At send time the flow's template wins when it exists, else the product's `brand.template`, else `brand.layout`. The Approvals preview uses the same order. The Templates page shows how many flows use each template, and a template a flow uses cannot be deleted (`409`). New column `flows.email_template`; Workers installs need `npx @claroshq/claros upgrade`. See [A template per flow](docs/guide/TEMPLATES.md#a-template-per-flow).

### Changed

- Flow editor, fixed copy: the body is a code editor (CodeMirror 6, MIT) with HTML highlighting, line wrapping, undo and highlighted `{{variables}}`; the insert buttons write at the cursor. A **Code / Preview / Both** switch above the email shows the code, the preview with the sample contact, or both: side by side with the preview kept in view while you type when the panel is wide enough, stacked otherwise. The choice is remembered per browser. The editor loads in its own chunk, only when an email is opened.

## [0.8.9] - 2026-11-25

### Changed

- Flow editor: the "Managed in config as code" notice can be dismissed. It stays dismissed in that browser, and a quiet **config as code** badge next to the flow status links to Settings, Config as code instead.

## [0.8.8] - 2026-11-25

### Added

- Flow editor redesign. A flow reads as a timeline (trigger, each email with its wait, early exits); selecting an email opens it beside the timeline with its real content: fixed copy with subject, preview text, body, variable and named-link insert buttons and a preview with a sample contact, or the AI instruction with examples and the links, knowledge base entry and context sources it may use. Delivery settings (review, topic, class, priority, re-entry) are explained choices on their own tab. One draft and one save bar replace the separate Save plan, Save steps and Save changes buttons. New flows start from an example (welcome, onboarding, trial ending, payment failed, win back, at-risk), a description, or blank. Flows applied from a config document say that the next `claros apply` replaces dashboard edits. `/flows/:id/edit?template=<slug>` opens the email that uses the template. See [Editing flows in the dashboard](docs/guide/FLOWS.md#editing-flows-in-the-dashboard).
- `GET /v1/flows/editor-context` (member): named links, context source names, date traits, whether an LLM is configured, and the product's templates with the flows that use them.
- `PUT /v1/email-templates/by-slug/:slug` (member): create a template, or update the subject and body of an existing one, by slug.
- `GET /v1/flows` and `GET /v1/flows/:id` return the flow's config slug (`slug`, null for flows created in the dashboard).
- `GET /v1/messages` returns `preview_html` for each message: the body in the product's branded shell (logo or name, accent bar, step eyebrow and preheader, footer with postal address), rendered as the drain renders it at send time. Only the unsubscribe link is a placeholder. The Approvals preview shows it, so a draft looks the way the recipient will see it instead of as an unstyled fragment.
- Person page actions: **Delete person** (owners; type the person's email or user id to confirm) erases the person as `DELETE /v1/contacts/:id` does, and **Exclude from mail** (any member) suppresses the address and cancels unsent messages as the Approvals action does. Before, both were API only.
- Notes on a person: the team writes free-text notes on the person's page, shown newest first with author and time. API: `GET`/`POST /v1/contacts/:id/notes`, `DELETE /v1/contacts/:id/notes/:noteId` (member session). New table `contact_notes` (Postgres migration `0032`, D1 migration `0012`). Notes are erased with the person and are never read by the engine or sent to the LLM.
- Sent Mail detail, **Made from**: links to the flow step and, when the step renders a template, to that template in the flow editor (`/flows/:id/edit?template=<slug>` opens it). `GET /v1/sent-log/:id` returns `template_ref` (the step's template in the current plan, the picked candidate's for a choose step, `null` for AI-drafted steps).
- Email templates: a **Templates** page in the dashboard sidebar lists the templates every email of a product can be sent in, each with a live preview in the product's brand. Seven are built in, four narrow (`classic`, `letter`, `banner`, `compact`) and three wide (`wide`, `broadsheet`, `canvas`); `classic` and `wide` are the existing narrow and wide layouts, unchanged byte for byte. **Use for this product** sets the new `settings.brand.template` (a built-in key or a custom template id), which wins over `brand.layout`. New table `email_layouts` for custom templates. See [Email templates](docs/guide/TEMPLATES.md).
- Template studio: open a template, describe a change in plain words in the docked chat, and the preview updates once the change is applied. The assistant works only on that template, knows what Outlook for Windows, Gmail, Apple Mail and Yahoo Mail render, and instead of applying a change that would break one of them it explains what would happen and proposes a version that works (**Apply the proposal**). Undo, an HTML view, desktop and phone previews, save as a new template (built-ins never change), save and use. It uses the product's LLM provider at authoring time only, never on the send path; its tokens count toward the daily LLM usage.
- Client checks without the LLM on every template change and save: missing `{{body}}` or `{{compliance_footer}}`, unknown placeholders, scripts, forms and frames block saving; flexbox, grid, positioning, background images, SVG, web fonts, CSS variables, `max-width` without an Outlook ghost table and more are listed with the clients affected and the fix.
- API: `GET/POST /v1/layouts`, `GET/PUT/DELETE /v1/layouts/:ref`, `PUT /v1/layouts/active`, `POST /v1/layouts/preview` and `POST /v1/layouts/assist` (owner session; reads and writes also with an admin key with the `config` scope). `brand.template` in `PATCH /v1/settings/tenant` and in the config document. `GET /v1/capabilities` lists the feature `email_templates`. Same behaviour on Postgres and D1; Workers installs need `npx @claroshq/claros upgrade` (the new migration).
- Topic subscriptions on the person page: a switch per marketing and lifecycle topic lets the team subscribe or unsubscribe a person (for example on request), or `PUT /v1/contacts/:id/topics` with `{"topics": {"<slug>": true|false}}` (member session). Recorded with source `admin`; a change emits `contact.subscribed` or `contact.unsubscribed` with `source: "admin"`. Transactional and unknown topics answer `400`. See [Topics and consent](docs/guide/TOPICS.md#setting-consent-from-the-dashboard).

### Changed

- Person timeline: a message's subject is now the visible link, to the mail as it was sent (Sent Mail detail); the flow name is plain text. Before, the flow name looked like the link and opened the flow editor. Opened from a person, Sent Mail detail links back to that person, and its Contact field links to the person.
- The person page shows the plan (`payment_status`) under Profile and says that profile fields come from identify calls.
- Settings, Branding no longer has the narrow or wide layout choice; the Templates page replaces it. `brand.layout` keeps working in the API and config documents and decides the template while `brand.template` is unset.

### Fixed

- Flow editor: a flow applied from a config document showed "No steps yet" for person-written flows and an empty prompt for AI flows, and Save plan replaced its templates with new `flow-<id>-step-<n>` copies. The editor now loads and saves the stored steps and their templates.
- Flow editor: the variable buttons offered `{{contact.name}}` and `{{contact.company}}`, which the renderer does not know, so an email that used them failed to render.
- Select fields narrowed with a width class kept their chevron at the far edge of the row (the flow topic picker).

- Email font in Outlook desktop and clients that drop the `<body>` style: the font stack is now also inline on every header, content and footer cell, and Outlook gets an Arial fallback in an mso-only style block. Before, Outlook could render the body in Times New Roman. Both layouts change; this is the only difference in the sent HTML.

## [0.8.7] - 2026-11-25

### Added

- Embedding provider, separate from the LLM provider: Settings, AI providers, Embeddings, or `GET/PUT/DELETE /v1/settings/embeddings` (owner session; new table `embedding_configs`). Providers: `openai` (default `text-embedding-3-small`) and `custom` (any OpenAI-compatible `/embeddings` endpoint). Saving verifies the endpoint with one embedding call that must return 1536 dimensions, and sends `dimensions: 1536` when the endpoint accepts it. Anthropic has no embeddings API, so a product that drafts with Anthropic can now embed with OpenAI. Saving or removing a provider with another endpoint, model or dimensions drops the stored vectors and starts re-embedding. See [Search and embeddings](docs/guide/KB.md#search-and-embeddings).
- Knowledge base search without embeddings: when a product has no embedding provider (or the query embedding fails), `kb_context` finds entries by shared words instead of returning nothing. `kb_ref` finds its entry whether or not it is embedded.
- Wide email layout, opt-in per product: `brand.layout` `"wide"` (Settings, Branding, `PATCH /v1/settings/tenant`, or `settings.brand.layout` in a config document). The card fills the reading pane, paragraphs stay at most 680 px wide, lists, buttons and the footer use the full width, and side padding drops from 40 px to 20 px under 760 px with full-width buttons. The default `"narrow"` is the current 600 px card; products that do not set `layout` send exactly the same HTML as before. See [Email layout](docs/guide/INSTALLATION.md#email-layout).
- `embedding_status` value `skipped` (badge "not embedded"): no vector and no job queued, because there was no embedding provider or the vectors were dropped after a model change. `POST /v1/kb/re-embed` picks these entries up.

### Changed

- An LLM config of provider `anthropic` or `ollama` without an explicit `embedding_model` is no longer used for embeddings. Before, every knowledge base entry of such a product ended `failed` (Anthropic answered 404). Run **Retry failed embeddings** once after upgrading: with no embedding provider the entries become `skipped`, with one they are embedded. OpenAI and custom LLM configs keep embedding as before.
- The LLM settings form no longer has an embedding model field; the embedding model is set under Embeddings. `PUT /v1/settings/llm` still accepts `embedding_model`.
- Settings, LLM provider is now Settings, AI providers (same URL, `/settings/llm`).

### Fixed

- Flows list: the row action for an active flow (**Pause**) and for a paused one (**Resume**) looked the same. Pause is now a quiet button with a pause icon; Resume and Activate are outlined with a play icon. The flow editor's buttons carry the same icons.
- `GET /v1/capabilities` reports `kb.semantic: true` on D1: D1 has done similarity search over stored vectors since v0.8.0 (without a vector index). The docs said D1 used full-text search; they now describe what runs.
- The Knowledge Base page no longer says failed entries "will not inform drafts": pinned entries and `kb_select` use them either way; only semantic search skips them.

## [0.8.6] - 2026-11-25

### Added

- Dashboard product picker. With two or more active products, signing in or opening a new tab shows a full-screen picker before the app: one card per product (name, slug, public host, role), the last chosen product highlighted, arrow keys, Enter and `1` to `9`. Archived products sit in a collapsed group and open read-only; instance admins can create a product there. The picker shows once per tab; `/products` opens it any time. See [Products](docs/guide/PRODUCTS.md#opening-and-switching-products-in-the-dashboard).
- `GET /v1/products` returns each product's `public_host` and `logo_url` (additive fields). `logo_url` is the product's `brand.logo_url` (an uploaded logo's hosted URL or an external URL), or `null`; it is read in the same list query on Postgres and D1.
- The product picker and the sidebar switcher show each product's brand logo, contained on a white tile in both themes, and fall back to the two-letter monogram when a product has no logo or the image does not load.

### Changed

- With exactly one active product the dashboard opens it directly, even when the user's home product or last used product is archived (before, it opened the archived product).
- The sidebar product switcher is a menu: monogram, name and slug or public host per product, a check on the open product, a filter field above six products, keyboard navigation, and "All products" and (instance admins) "New product" actions. It lists active products only; archived products open from the picker or Settings, Products, and an open archived product is tagged "archived".
- Docs: the Quickstart covers both install paths (Docker + Postgres and Cloudflare Workers + D1) side by side, tracking a first event and adding a second product. Installation gains a "Choose a runtime" comparison, a Cloudflare section and Workers upgrades. README presents multi-product instances; Products and Concepts describe the picker, product selection in the API and archiving.

## [0.8.5] - 2026-11-25

### Added

- Brand logo upload: upload the product's logo (PNG or JPEG, at most 256 KB) in Settings, Branding, or with `POST /v1/settings/brand/logo` (the image is the request body; owner session or an admin key with the `config` scope). Claros stores it in the database (Postgres `bytea`, D1 `BLOB`, new table `brand_assets`) and serves it without authentication at `/brand/logo` on the product's public host and at `/brand/<product slug>/logo` on the instance host, so the logo in mail no longer depends on another site staying reachable. The upload sets `brand.logo_url` to the hosted URL with a `?v=` content hash (cached for a year) and, when unset, `brand.logo_height` from the image. Older `?v=` URLs keep showing the current logo. SVG and other types answer `415`, larger files `413`. `GET /v1/settings/brand/logo` returns the logo's details and `DELETE` removes it. An external `brand.logo_url` still works and replaces the upload in mail; `GET /v1/config` exports the hosted URL, so applying an export again changes nothing. `GET /v1/capabilities` lists the feature `brand_logo_upload`. Same behaviour on Postgres and D1; Workers installs need `npx @claroshq/claros upgrade` (the new migration and the `/brand/*` route). See [Brand logo](docs/guide/INSTALLATION.md#brand-logo).

## [0.8.4] - 2026-11-25

### Added

- `settings.lifecycle.engagement_events`: the `track` event names that count as activity. When set, only those events update a contact's last seen time, count toward engagement depth and move contacts back to `engaged` (or `churned` to `resurrected`), and `identify` no longer counts as activity. Events outside the list are still stored, still trigger flows, still count for `activation_events` and still feed conditions and history. Unset or empty keeps the previous behaviour: every `track` and `identify` counts. Set it in the config document (`claros apply`, `PUT /v1/config`); the config schema and `GET /v1/capabilities` (feature `engagement_events`) include it. Same behaviour on Postgres and D1. See [Activity and lifecycle states](docs/guide/CONCEPTS.md#activity-and-lifecycle-states).

## [0.8.3] - 2026-11-25

### Changed

- The CLI is published on npm as `@claroshq/claros` (the unscoped name `claros` belongs to another package). Run it with `npx @claroshq/claros <command>` (for example `npx @claroshq/claros upgrade`), or install it with `npm i -g @claroshq/claros`, which still gives you the `claros` command. Commands and options are unchanged. Wherever earlier release notes say `npx claros ...`, use `npx @claroshq/claros ...`.

### Fixed

- `POST /v1/kb/import` and `POST /v1/import/messages` accept JSONL sent as `application/x-ndjson`, `application/jsonl` or `application/x-jsonlines`, in addition to `text/plain` and JSON. Before, those media types got `415 Unsupported Media Type`.

## [0.8.2] - 2026-11-25

### Fixed

- `claros deploy` and `claros upgrade` now add the Cloudflare Email Service `send_email` binding `EMAIL` to the generated Worker configuration, so a `cloudflare` transport works on a CLI-installed instance without an API token. Onboard the sender domain to Email Service in the Worker's account, then add a `cloudflare` transport without `account_id` and `api_token`; it carries transactional topics only. A `cloudflare` transport stored with an `account_id` and `api_token` keeps using the REST API with those credentials, also when the Worker has the binding. Run `npx claros upgrade` on existing instances. See [Cloudflare Email Service on a Workers install](docs/guide/TRANSPORTS.md#cloudflare-email-service-on-a-workers-install).

## [0.8.1] - 2026-11-25

### Fixed

- `claros upgrade` no longer aborts before migrating on every D1 database: `wrangler d1 export` refuses databases with virtual tables, and the knowledge-base search index (`kb_fts`) is an FTS5 table. The upgrade now records a D1 Time Travel bookmark before migrating (printed with its restore command and kept in the state file) and exports only the regular tables to the SQL backup. A failed export only warns; the upgrade stops before migrating only when neither backup could be taken. After restoring from the SQL file, rebuild the search index with `INSERT INTO kb_fts(kb_fts) VALUES('rebuild')`; see [Upgrade backups](docs/install/cloudflare.md#upgrade-backups).

## [0.8.0] - 2026-11-25

Claros 0.8 adds a second install option, Cloudflare Workers + D1 (`npx claros deploy`), next to Postgres + Node with Docker, which stays fully supported. Both run the same HTTP API and engine. One instance can now serve several products, each with topics and consent, several transports with routing, admin keys, config as code, signed webhooks and an analytics sink, and the engine gains date schedules, a context hook, knowledge base v2, the `choose` step and send-history import. Postgres installs upgrade in place: the v0.6 and v0.7 HTTP API, ingest contract, Docker environment variables and data keep working. Read the upgrade notes for the behaviour changes.

### Added

#### Install options

- Cloudflare Workers + D1 as an additional install option. `apps/worker` runs the same API and job handlers as one Worker on D1, with Cloudflare Queues for jobs, one Cron Trigger for the periodic jobs and the dashboard as Static Assets. Local trial with `wrangler dev`. The Postgres + Node install is unchanged. See [Install on Cloudflare Workers + D1](docs/install/cloudflare.md).
- `claros` npm package (`packages/cli`): `npx claros deploy` creates or updates a Claros instance on Cloudflare Workers + D1 (D1 database, queues, secrets, migrations, custom domains, first-account claim URL); also `upgrade`, `products set-host`, `doctor` and `claim-url`. Every step is idempotent and it never changes DNS records.
- `GET /v1/capabilities`: backend, runtime, knowledge base search, events partitioning, transport kinds and a list of feature ids.
- `GET /version` has an optional `version` field (the Claros release) when `CLAROS_VERSION` is set; `claros deploy` sets it. Without it the response is unchanged.

#### Products and instance administration

- Multi-product instances: one install can serve several products, each with its own contacts, flows, settings and team. Existing installs keep one product and work as before. See [Products](docs/guide/PRODUCTS.md).
- Instance admins manage the install: they see every product, act on each as an owner, and create, rename and archive products (`GET/POST /v1/products`, `PATCH /v1/products/:slug`, `POST /v1/products/:slug/archive` and `/unarchive`) and instance settings (`GET /v1/instance`, `PUT /v1/instance/settings/:key`). The upgrade makes the active owners of the oldest product instance admins; the person who claims a fresh install is one.
- Dashboard requests pick a product with the `X-Claros-Product: <slug>` header or `?product=<slug>`; without either they act on the session's product, as before. The dashboard shows a product switcher when you can act on more than one product, and a Settings, Products page for instance admins.
- Archived products stay readable and stop: dashboard API writes answer `409 {"error": "Product is archived."}`, `POST /v1/track`, `/v1/identify` and `/v1/batch` answer `403 {"error": "Product is archived."}`, the scan skips them and the drain does not send their approved messages. Unarchiving resumes both.
- Inviting an address that already belongs to a user of another product adds the product to that user (one login per person).
- Product public hosts in mail: a product with a `public_host` gets `https://<public_host>` in the unsubscribe links of its mail (and of the test email) instead of `BASE_URL`. On a product's public host the unsubscribe pages answer only for that product's links (404 otherwise); the instance host keeps serving every product, so links already sent keep working.
- Instance keys (`clr_ik_`): instance admins create them (Settings, Products, Instance keys; `GET/POST /v1/instance/keys`, `POST /v1/instance/keys/:id/revoke`) with scopes `products:write`, `keys:write`, `transports:write`, `instance:read` and `people:erase`. They manage products, a product's admin keys and transports (product from `X-Claros-Product` or `?product=`), read the instance, and never authenticate ingestion or other product routes. See [API keys](docs/guide/API_KEYS.md#instance-keys).
- `DELETE /v1/instance/people/:email` erases a person (by email, ignoring case) in every product (instance admin or `people:erase`).

#### Topics and transports

- Topics and consent: products can define topics (`marketing`, `lifecycle`, `transactional`) with `GET/POST /v1/topics` and `PATCH /v1/topics/:id`, and give a flow a topic (`topic_id` on flows). A contact unsubscribed from a topic, or not opted in to an opt-in topic, does not receive its mail (suppressed with `status_reason = topic_unsubscribed`); transactional topics ignore topic unsubscribes, and the suppression list still blocks everything. Identify `traits.topics` (`{ "<slug>": true | false }`) records consent; `GET /v1/contacts/:id` lists topic statuses as `topics`. Dashboard: Settings, Topics, a topic picker in the flow editor, and topic statuses on a person's page. See [Topics and consent](docs/guide/TOPICS.md).
- Topics `mirror_only` (dashboard toggle "Mirror only"): the topic mirrors a consent kept elsewhere and no flow may send on it; config apply and the flows API refuse a flow on it.
- Unsubscribe per topic: the one-click link of a message with a marketing or lifecycle topic unsubscribes that topic only; links without a topic (all mail sent before this release, and messages without a topic) unsubscribe the whole product as before. The unsubscribe page lists the product's topics with checkboxes plus "Unsubscribe from all".
- Several transports per product with routing: `GET/POST /v1/settings/transports`, `PATCH/DELETE /v1/settings/transports/:id`, `POST /v1/settings/transports/:id/test` and `PUT /v1/settings/transport-routing` (`transactional`, `default`). Transactional-topic mail uses the transactional route, everything else the default route; without routing the oldest transport sends everything, as before. Transports gain an optional name and Reply-To; `daily_limit` applies per transport. Dashboard: Settings, Transports. See [Transports](docs/guide/TRANSPORTS.md).
- Cloudflare Email Service transport (`cloudflare`), for transactional mail only: the REST API with an account id and API token, or the Workers `send_email` binding `EMAIL`. A non-transactional message routed to it fails with `status_reason = transport_policy`, and routing refuses it as the default transport (400).
- SMTP on Cloudflare Workers uses `worker-mailer`.
- Resend sends carry `reply_to` (transport Reply-To, else the branding Reply-To) and tags `claros_tenant`, `claros_message_id` and `claros_flow`.

#### Alerts

- Operational alerts (G25), on Postgres + Node and on Workers + D1: dead-lettered jobs, job exceptions, late periodic jobs, send error rates and provider authentication errors, approved mail left unsent (no usable transport or no `UNSUBSCRIBE_SIGNING_KEY`), Resend webhook failures and LLM error rates are recorded as events (kept 30 days) and grouped into alerts. Error and critical alerts are mailed within 5 minutes, repeats at most hourly, at most 10 alert mails per hour; a daily digest goes out at 07:00 UTC. Alert mail is transactional and goes through a product's transactional route. Settings `alerts.email` (default: the oldest instance admin), `alerts.enabled` and `alerts.via_product`. `GET /v1/instance/health`, `POST /v1/instance/alerts/:fingerprint/resolve` and `/mute`, and a Settings, Health page for instance admins. See [Alerts and health](docs/guide/ALERTS.md).

#### Admin keys and config as code

- Admin API keys (G1): owners create product admin keys (`clr_ak_...`) with scopes (`config`, `suppressions`, `messages`, `contacts:read`, `contacts:delete`, `broadcasts`, `kb`) under Integrate or with `POST /v1/ingestion/keys` `{"kind": "admin", "scopes": [...]}`. Management routes accept `Authorization: Bearer clr_ak_...` for the scopes the key carries, on the key's product only; ingestion keys never reach them and admin keys never write events. Keys with the `config` scope can also list flows (`GET /v1/flows`) and pause or resume one by id or slug (`POST /v1/flows/:ref/pause`, `/resume`). See [API keys](docs/guide/API_KEYS.md).
- Config as code (G2): `PUT /v1/config` (`?dry_run=1` for the diff) applies one JSON document of flows, templates, topics, transport routing by name, settings and webhooks, upserted by slug, atomically, bumping `config_version`; `prune: true` removes unlisted items. Unknown step fields are rejected, and `settings.data_sources` entries are validated (`url`, `secret`, `secret_ref` or `secret_env`, `timeout_ms`, `signature`, `modes`, `response_shape`). The apply reports `warnings` (trigger keys a trigger type does not read, date triggers on undeclared date traits, nurture-class date schedules) without blocking. `GET /v1/config` exports the current configuration, including `mirror_only`, `batch_interval_minutes` and the settings below. `claros apply -f claros.config.json [--dry-run]` in the CLI prints the diff and the warnings. JSON Schema: `docs/reference/claros.config.schema.json`. Dashboard: Settings, Config as code downloads the product's configuration as `claros.config.json`. See [Config as code](docs/guide/CONFIG.md).
- Settings in the config document: `lifecycle` (lifecycle thresholds), `brain.assess` (`enabled`, score `threshold`), `llm_daily_token_budget` (over budget, drafts wait at `pending_generation` with `status_reason = llm_budget`, shown on the Approvals page; resets at midnight UTC), `approvals.daily_digest` (a daily waiting-approvals mail to the product's owners at 08:00 product time, through the transactional route) and webhook `batch_interval_minutes`.
- `PUT /v1/flows/:id/steps`: write a flow's plan as explicit steps (the config document's step shape, every field), for members and admin keys with the `config` scope; the plan is stored as compiled.
- Suppression API (G12): bulk `POST /v1/suppressions` `{"emails": [...], "reason": ...}`, `DELETE /v1/suppressions/:email` (complaint and hard-bounce suppressions only with `?force=1`), `GET /v1/suppressions?since=`, and `DELETE /v1/contacts/:external_id` to erase a contact with its events, memberships and messages.
- Approval actions (G20): edit a pending message (`PATCH /v1/messages/:id`, the drafted version is kept), regenerate it with an optional forced action type (`POST /v1/messages/:id/regenerate`), cancel an approved message (`/cancel`, new status `cancelled`) or send it back to review (`/unapprove`), and exclude a person (`POST /v1/contacts/:id/exclude`: suppression plus every unsent message cancelled). Messages record `approved_by`, `rejected_by` and `edited_by`. The Approvals screen gains edit, regenerate, exclude, an "Approved, not sent yet" list and keyboard shortcuts (`j`/`k`, `a`, `r`, `e`). See [Approvals](docs/guide/APPROVALS.md).
- Messages API: `context_snapshot`, `choose`, `opening_line`, `kb_entry_id` and `imported` on messages.

#### Webhooks and analytics

- Signed outbound webhooks (G5): `message.sent`, `delivered`, `opened`, `clicked`, `bounced`, `complained`, `failed`, `pending_approval` (batched per endpoint, window `batch_interval_minutes`, default 15), `contact.subscribed`, `unsubscribed`, `resubscribed`, `suppressed`, `flow.enrolled`, `flow.exited`. Events are written to an outbox with the change they report and delivered with Standard Webhooks signatures, retried with backoff (1 minute to 12 hours) and marked dead after 12 attempts. `message.failed` also fires when the recovery job gives up on a stuck message and when content generation fails permanently; `contact.subscribed` and `contact.unsubscribed` fire when an identify call's `topics` changes a topic status; `contact.suppressed` fires for the suppression API (single and bulk) and CSV suppression imports. See [Webhooks](docs/guide/WEBHOOKS.md).
- Webhooks API and dashboard page: `GET/POST /v1/webhooks`, `PATCH/DELETE /v1/webhooks/:slug`, `POST /v1/webhooks/:slug/rotate` (new signing secret, shown once) and `GET /v1/webhooks/:slug/deliveries` (latest 50), for owners and admin keys with the `config` scope. Settings, Webhooks lists endpoints and their deliveries. See [Webhooks](docs/guide/WEBHOOKS.md#managing-webhooks).
- Analytics sink (G30): product setting `analytics` sends `flow_enrolled`, `flow_exited`, `email_sent`, `email_clicked`, `email_bounced`, `email_complained`, `email_unsubscribed`, `approval_decided` and `choose_decided` keyed to the contact's `external_id`, to StatsRaven (`/ingest`) or a webhook, through the same outbox. No open events.
- UTM tagging (G6): product setting `link_tracking` adds UTM parameters and `clr_cid=<message id>` to links on the product's domains when a message is sent; never on unsubscribe or footer links, never overwriting a parameter.

#### Flows and engine

- Date triggers (G3): flow triggers `date_property` (`{"property": "trial_ends_at", "offset": "-3d"}`) and `date_schedule` (`{"anchor": "first_paid_at", "offsets": ["1d", "3d", "7d"], "repeat": "30d", "max_sends": 7}`), with `send_at_local` (contact timezone, else the product's) and `where` conditions checked at every send. Declared `settings.date_traits` are indexed on identify; a contact enrolls once per date value; a moved or removed date exits the old enrollment (`date_changed`) and cancels its unsent messages. Step condition `{"date_unchanged": true}` and step `expires_after` (unsent messages are cancelled with reason `expired`). See [Flows](docs/guide/FLOWS.md#date-triggers).
- Flow class `scheduled`: runs alongside other flows (it does not take the contact's one nurture slot) but respects frequency caps and send windows. Recommended for long date schedules. See [Flows](docs/guide/FLOWS.md#flow-classes).
- Triggers: `where` on every trigger type (lifecycle transition, segment, manual, dates, events); `trigger.event` may be a list of event names; a lifecycle transition without `from` matches any previous state; segment triggers by lifecycle state and engagement depth (`{"lifecycle_states": [...], "engagement_depths"?: [...]}`) besides a retention-grid cell.
- Manual enrollment: `POST /v1/flows/:id-or-slug/enroll` enrolls listed contacts (`external_ids`) or, page by page, every contact meeting the trigger's `where` (member session, or admin key scope `config`).
- Trait and send-history conditions (G4, G28): `{trait: {key, op, value}}`, `{history: {flow | action_type | topic, within, op}}` and `{first_contact: true | false}` on step conditions, step and plan exits, and event triggers (`{event, where: [...]}`).
- Condition combinators: `{"all": [...]}`, `{"any": [...]}` and `{"not": ...}` (up to 4 deep) on step `condition` and `exit_condition`, plan `exit_conditions` entries, trigger `where` and choose-candidate `when`; a list where one condition is expected means all. New audience leaves `{"lifecycle_state": ...}` and `{"lifecycle_state_not": ...}` in `where` and `when`. See [Conditions](docs/guide/CONFIG.md#conditions).
- Context sources (G11): `settings.data_sources` and step `context`, `on_empty`, `on_error`. Claros posts a signed (Standard Webhooks) request at render time; the data is stored on the message, shown in approvals, and usable in templates (`{{context.*}}` with Mustache sections) and by the drafting model. Data source secrets are stored encrypted.
- The `choose` step (G27): candidates with `when`, `kb_select`, `context`, `cooldown`; deterministic filters run first, the LLM picks one eligible candidate or none, and the decision (choice, eligible set, filtered-out reasons, reason) is stored on the message, shown in approvals and sent to the analytics sink as `choose_decided`. A product without an LLM cannot apply a choose step.
- Knowledge base v2 (G18, G15): entries gain `category`, `external_key`, `data`, `pinned`; step `kb_select` (`category`, `exclude_used`, `pick`, `tags_any_from_trait`) never sends an entry twice to a contact; pinned entries always reach the drafting model. `POST /v1/kb/import` (admin key scope `kb`) and `claros kb import <file> [--dry-run] [--force]` upsert by `external_key` without overwriting entries edited in Claros and never delete. Dashboard: entries show and edit `category` and `pinned`, and show `external_key` and `data` read-only. See [Knowledge base](docs/guide/KB.md).
- History import (G21): `POST /v1/import/messages` (admin key scope `messages`) and `claros import messages <file.jsonl>` store a product's earlier sends as sent, imported messages that count for caps, re-entry, history conditions, cooldowns and KB deduplication. See [Importing send history](docs/guide/IMPORT.md).
- Step persona fields: `from_name` (display name; the address stays the transport's sender), `reply_to`, `eyebrow` (a label above the body) and `preheader` (hidden inbox preview text), applied when the mail is sent; a choose candidate may set its own `eyebrow`.
- Template variables `{{event.*}}` (properties of the event that enrolled the contact, kept on the enrollment) and `{{traits.*}}` (alias of `{{contact.properties.*}}`), with Mustache sections over traits.
- Named links and checks on AI drafts (G19): `{{links.<name>}}` in templates and instructions; once a product declares `links` or tracked domains, a draft with any other URL fails with `status_reason = link_not_allowed`. `settings.brain.text_rules` accepts `{"find", "replace"}` and `{"forbid"}` rules applied after drafting (`text_rule_forbidden`), besides plain writing rules.
- Step `allowed_links` (restricts the named links and the link allowlist of that step) and `single_cta` (at most one link: drafts with more fail with `status_reason = single_cta`; the config apply refuses a fixed template with more).
- Product guidelines and language (G22): `settings.brain.guidelines` reaches the drafting and value-gate models; the product `locale` sets the drafting language and the language of the mail footer and unsubscribe pages (English and Spanish).
- AI opening line in fixed templates (G29): a `{{brain.opening}}` slot gets one drafted line (at most 240 characters), shown in approvals. Templates without it make no LLM call.
- Flow compilation: the compile prompt teaches the condition combinators, trait / history / first_contact leaves, choose steps and the product-data step fields, and lists the product's link names, data sources and KB categories.
- Dashboard flow editor: every trigger type can be created and edited after creation (date property, date schedule, several events, segment by lifecycle state and engagement depth, manual, and `where` conditions on any trigger); a plan editor for every step field (choose steps and candidates, context sources, `kb_select`, `expires_after`, from name, reply-to, eyebrow, preheader, `allowed_links`, `single_cta`) with a condition builder for `all`, `any` and `not` and a JSON mode; flow class (including `scheduled`), priority and re-entry in the flow's settings.

### Changed

- List-Unsubscribe (D18): messages whose topic kind is `transactional` no longer carry the `List-Unsubscribe` and `List-Unsubscribe-Post` headers; their footer with the postal address and unsubscribe link is unchanged. Every other message, including every message without a topic, carries them as before.
- With several transports, `PUT /v1/settings/transport` replaces the default transport only and `GET /v1/settings/transport` returns the default transport. A product with one transport sees no difference.
- First-account claim: the token is stored hashed in the new `claim_tokens` table instead of in the server's memory, and expires after 24 hours. The server still prints the claim URL at startup while no user exists and mints a new one on every restart (older unconsumed links stop working). Any API instance behind a load balancer can now serve the claim. On Workers, `/claim` is open while no user exists and uses tokens minted by `claros deploy` / `claros claim-url`.
- `GET /auth/me` reports the role and product (`tenantId`) of the product the request acts on. Without a product header this is the session's product, as before.
- New API keys get the prefixes `clr_pk_` (publishable) and `clr_sk_` (secret) instead of `cl_pub_` and `cl_live_`. Existing keys keep working.
- `GET /v1/messages` orders critical-class flows first, then oldest first, and adds the flow name and class, approval actors and the drafted version of edited messages to each message. Cursors from earlier responses keep working.
- A permanent provider failure now records the provider's error as the message's `status_reason` (`provider_error: ...`), and the drain records the sending transport on the message before the send (`transport_id`), so failed sends are attributed to their transport.
- Embedding a knowledge base entry no longer changes its `updated_at` (the embedding is derived data, not an edit).

### Fixed

- The branding Reply-To (`brand.reply_to`) is now sent as the Reply-To of mail when the transport has none. Before, it was stored but not used.

### Upgrade notes

- Docker + Postgres installs: `git pull`, then `docker compose build` and `docker compose up`. Migrations `0023` to `0029` run on boot (or with `scripts/migrate.sh` / `npm run db:migrate` when `CLAROS_MIGRATE_ON_BOOT` is off). They only add tables, nullable or defaulted columns and indexes; existing data, keys and sessions keep working. Take a backup first: there is no schema downgrade.
- New Cloudflare Workers + D1 installs: `npx claros deploy`, see [Install on Cloudflare Workers + D1](docs/install/cloudflare.md). Later upgrades: `npx claros upgrade`. Moving an existing Postgres install to D1 is not part of this release; Postgres installs stay on Postgres.
- Behaviour changes to be aware of:
  - `List-Unsubscribe` and `List-Unsubscribe-Post` are omitted only on messages whose topic kind is `transactional`. Nothing changes until you create a transactional topic and put flows on it.
  - Once a product has a `public_host`, unsubscribe links in its new mail use that host; point the host at Claros (DNS and reverse proxy on Node, `claros products set-host` on Workers) before setting it. Links already sent keep working on the instance host.
  - The branding Reply-To is now sent when the transport has none.
  - The first-account claim URL expires after 24 hours and a restart mints a new one.
  - New API keys use the `clr_` prefixes; existing `cl_` keys keep working.
  - Archived products reject ingestion with `403` and stop sending.
  - Once a product declares `links` or `link_tracking.domains`, AI drafts with other URLs fail with `link_not_allowed`. Earlier products keep their behaviour until they declare them.
- `0023_instance_layer` adds the `memberships` and `instance_settings` tables, new nullable `tenants` columns (`archived_at`, `public_host`, `locale`) and `config_version`, `users.instance_role`, and makes `api_keys.tenant_id` nullable for instance keys. It backfills one membership per existing user and makes the active owners of the oldest product instance admins.
- `0024_claim_tokens` adds the `claim_tokens` table.
- `0025_topics_transports` adds the `topics` and `contact_topics` tables, nullable `flows.topic_id`, `lifecycle_messages.topic_id`, `transport_id` and `status_reason`, and nullable `transport_configs.kind`, `name` and `reply_to`; existing transports get `kind` = their provider. Nothing else changes until topics or a second transport are configured.
- `0026_ops_alerts` adds the `ops_events` and `ops_alerts` tables. A new periodic job, `claros.alerts-digest` (daily 07:00 UTC), is scheduled on start. Installs without an alert recipient mail the oldest instance admin once a transport exists; set `alerts.enabled` to `false` to keep alerts on the Health page only.
- `0027_integration_surface` adds `api_keys.scopes`, `flows.slug` (unique per product when set), the approval columns on `lifecycle_messages` (`approved_by`, `rejected_by`, `edited_by`, `edited_at`, `original_subject`, `original_body_html`, `original_body_text`, `forced_action_type`) and the `webhook_endpoints` and `webhook_outbox` tables. A new periodic job, `claros.webhook-delivery`, runs every minute on Postgres + Node (every 5-minute tick on Workers); it does nothing until a product configures a webhook or an analytics sink.
- `0028_p5_engine` adds the `contact_dates` table, `flow_memberships.anchor_at`, the knowledge base columns (`category`, `external_key`, `data`, `pinned`, `imported_at`) and the message columns for imports, expiry, context, choose decisions and opening lines.
- `0029_p5b_readiness` adds the `tenant_daily_usage` table, `flow_memberships.trigger_properties` and `topics.mirror_only`.
- The D1 schema is in `drizzle/migrations-sqlite` (`0000` to `0009`); `claros deploy` and `claros upgrade` apply it.

## [0.7.0] - 2026-11-25

This release changes how Claros is built and developed, not what it does. The HTTP API, the Docker install and the database are compatible with v0.6.

### Changed

- The HTTP layer moved from Fastify to [Hono](https://hono.dev), so the same API can later run on Cloudflare Workers. The HTTP API is unchanged: every v0.6 route, status code, response body and error shape is kept, and a route-parity test guards the v0.6 route list. On Node the server runs on `@hono/node-server`. One intended difference: every route now also answers with a trailing slash (`/health/` returned 404 before, now 200).
- Log output: the server still writes one JSON object per line for startup, warnings and errors, but no longer prints the two per-request access lines ("incoming request" / "request completed") Fastify emitted. Put a reverse proxy access log in front if you relied on them.
- The repository is now the single source of Claros development. Earlier releases were published here from a separate repository; the history and tags of this repository are kept.
- Contribution model: pull requests are now accepted and run the `check` workflow. See CONTRIBUTING.md.
- Development tooling moved from pnpm + turbo to npm workspaces (`npm install`, `npm run build`, `npm test`, `npm run check`). The Docker image and `docker compose` commands are unchanged for users.
- The guides moved from `guide/` to `docs/guide/`.
- `CLAROS_EDITION` is no longer read. Claros has one open-source edition; `/health`, `/version` and `/v1/diagnostics` still report `"edition": "community"` for compatibility.
- `CLAROS_SERVE_DASHBOARD` now defaults to `true` in every case (it was already `true` for every open-source install).
- The compose (dev-stage) container rebuilds the packages on every start, so the running code always matches the checked-out source after a `git pull`.

### Removed

- References to a hosted Cloud edition. There is no hosted Claros service.

### Upgrade notes

- No database migration is needed; existing data, keys and sessions keep working.
- Docker installs: `git pull`, then `docker compose build` and `docker compose up`. On the first start the container replaces the old pnpm-installed `node_modules` in your checkout with an npm install and rebuilds the packages (this needs network access once and takes a minute); later starts skip that step. You do not need to run `docker compose run --rm install` again.
- From source: delete `node_modules` and any `pnpm-lock.yaml` leftovers, then `npm install` and `npm run build`.
- If you set `CLAROS_EDITION`, you can remove it; it is ignored.

## [0.6.4] - 2026-08-14

See the [GitHub Release](https://github.com/claroshq/claros/releases/tag/v0.6.4).

## [0.6.3] - 2026-08-07

See the [GitHub Release](https://github.com/claroshq/claros/releases/tag/v0.6.3).

## [0.6.2] - 2026-08-07

See the [GitHub Release](https://github.com/claroshq/claros/releases/tag/v0.6.2).

## [0.6.1] - 2026-08-07

See the [GitHub Release](https://github.com/claroshq/claros/releases/tag/v0.6.1).

## [0.6.0] - 2026-08-07

See the [GitHub Release](https://github.com/claroshq/claros/releases/tag/v0.6.0).

Earlier releases (v0.0.1 to v0.5.2) are listed on the [releases page](https://github.com/claroshq/claros/releases) and as tags.

[Unreleased]: https://github.com/claroshq/claros/compare/v0.23.0...HEAD
[0.23.0]: https://github.com/claroshq/claros/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/claroshq/claros/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/claroshq/claros/compare/v0.20.1...v0.21.0
[0.20.1]: https://github.com/claroshq/claros/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/claroshq/claros/compare/v0.19.6...v0.20.0
[0.19.6]: https://github.com/claroshq/claros/compare/v0.19.5...v0.19.6
[0.19.5]: https://github.com/claroshq/claros/compare/v0.19.4...v0.19.5
[0.19.4]: https://github.com/claroshq/claros/compare/v0.19.3...v0.19.4
[0.19.3]: https://github.com/claroshq/claros/compare/v0.19.2...v0.19.3
[0.19.2]: https://github.com/claroshq/claros/compare/v0.19.1...v0.19.2
[0.19.1]: https://github.com/claroshq/claros/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/claroshq/claros/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/claroshq/claros/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/claroshq/claros/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/claroshq/claros/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/claroshq/claros/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/claroshq/claros/compare/v0.13.3...v0.14.0
[0.13.3]: https://github.com/claroshq/claros/compare/v0.13.2...v0.13.3
[0.13.2]: https://github.com/claroshq/claros/compare/v0.13.1...v0.13.2
[0.13.1]: https://github.com/claroshq/claros/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/claroshq/claros/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/claroshq/claros/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/claroshq/claros/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/claroshq/claros/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/claroshq/claros/compare/v0.8.15...v0.9.0
[0.8.15]: https://github.com/claroshq/claros/compare/v0.8.14...v0.8.15
[0.8.14]: https://github.com/claroshq/claros/compare/v0.8.13...v0.8.14
[0.8.13]: https://github.com/claroshq/claros/compare/v0.8.12...v0.8.13
[0.8.12]: https://github.com/claroshq/claros/compare/v0.8.11...v0.8.12
[0.8.11]: https://github.com/claroshq/claros/compare/v0.8.10...v0.8.11
[0.8.10]: https://github.com/claroshq/claros/compare/v0.8.9...v0.8.10
[0.8.9]: https://github.com/claroshq/claros/compare/v0.8.8...v0.8.9
[0.8.8]: https://github.com/claroshq/claros/compare/v0.8.7...v0.8.8
[0.8.7]: https://github.com/claroshq/claros/compare/v0.8.6...v0.8.7
[0.8.6]: https://github.com/claroshq/claros/compare/v0.8.5...v0.8.6
[0.8.5]: https://github.com/claroshq/claros/compare/v0.8.4...v0.8.5
[0.8.4]: https://github.com/claroshq/claros/compare/v0.8.3...v0.8.4
[0.8.3]: https://github.com/claroshq/claros/compare/v0.8.2...v0.8.3
[0.8.2]: https://github.com/claroshq/claros/compare/v0.8.1...v0.8.2
[0.8.1]: https://github.com/claroshq/claros/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/claroshq/claros/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/claroshq/claros/compare/v0.6.4...v0.7.0
[0.6.4]: https://github.com/claroshq/claros/compare/v0.6.3...v0.6.4
[0.6.3]: https://github.com/claroshq/claros/compare/v0.6.2...v0.6.3
[0.6.2]: https://github.com/claroshq/claros/compare/v0.6.1...v0.6.2
[0.6.1]: https://github.com/claroshq/claros/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/claroshq/claros/compare/v0.5.2...v0.6.0
