# UAT Checklist — AI Personal & Conversation Assistant (`v5.0.0`)

Living User Acceptance Testing (UAT) document. Updated on every slice/feature change.

- **Status Legend:** `[ ]` Pending · `[x]` Pass · `[!]` Fail (add note) · `[-]` Deferred
- **Test Environment:** Windows 10/11 · Electron 28 · Groq API key (free or dev tier) · Headphones recommended during live tests.

---

## A. App Launch, Title Bar & Global Hotkeys

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| A1 | Run `npm start` | TypeScript compiles (`0 errors`) and floating overlay appears top-right | `[ ]` | |
| A2 | Title bar drag | Dragging empty area of title bar moves the overlay smoothly | `[ ]` | |
| A3 | Status dot & subtitle | Shows `idle` by default; turns red (`rec`), yellow (`thinking`), green (`ok`) accurately | `[ ]` | |
| A4 | **`⚙`** Setup toggle button | Collapses/expands API key, Role/Model, and Context area cleanly | `[ ]` | |
| A5 | **`—`** Minimize button | Shrinks window height to title bar (~48px) | `[ ]` | |
| A6 | **`✕`** Hide button | Hides window (does not crash app) | `[ ]` | |
| A7 | **`Ctrl+Shift+Space`** | Toggles show/hide from any app | `[ ]` | |
| A8 | **`Ctrl+Shift+M`** | Toggles minimize/restore from any app | `[ ]` | |
| A9 | **`Ctrl+Shift+P`** | Toggles screen-share privacy from any app & updates badge immediately | `[ ]` | |
| A10 | Readability over VS Code / browser | Dark overlay background (`0.96` opacity) keeps all text crisp | `[ ]` | |

---

## B. Screen-Share Privacy Mode (`S1`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| B1 | Default launch state | Title bar pill shows green **`🛡 Private`** | `[ ]` | |
| B2 | Snipping Tool (`Win+Shift+S`) while `Private` | Overlay is **excluded/invisible** in captured screenshot | `[ ]` | |
| B3 | Click **`🛡 Private`** pill | Switches to amber **`👁 Visible`** + status message | `[ ]` | |
| B4 | Snipping Tool (`Win+Shift+S`) while `Visible` | Overlay **appears** in captured screenshot | `[ ]` | |
| B5 | Teams / Zoom / Meet / OBS share test | Overlay is hidden while **`🛡 Private`** is ON | `[ ]` | |
| B6 | Re-enable via **`Ctrl+Shift+P`** | Pill switches back to green **`🛡 Private`**; hidden again | `[ ]` | |
| B7 | Security sanity (`window.require`) | Renderer cannot access raw Node `require('fs')` (`contextIsolation: true`) | `[ ]` | |

---

## C. Setup Panel (API Key, Role, Model & Context)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| C1 | API key input persistence | Paste Groq key → restart app → key is still prefilled | `[ ]` | |
| C2 | **`Free key ↗`** link | Opens `https://console.groq.com/keys` in default browser | `[ ]` | |
| C3 | **`🔄`** Fetch Live Models button | Loads active **chat-only** models (NO `whisper`, `orpheus`, `tts`, `guard`, `playai`) | `[ ]` | |
| C4 | Default model selection | Prioritizes `llama-3.3-70b-versatile` (never auto-selects TTS/audio model) | `[ ]` | |
| C5 | Custom model option (`➕ Custom model...`) | Prompts for model ID, adds it to dropdown, persists across reload | `[ ]` | |
| C6 | Role dropdown | Changing role updates session config without error | `[ ]` | |
| C7 | Context textarea | Pasting business/product/JD/resume context saves for live advice & Q&A | `[ ]` | |

---

## D. Legacy Modes Regression (`🎙 Voice` & `⌨ Type`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| D1 | **`🎙 Voice`** tab | Record → Stop → auto-transcribes with Whisper → displays numbered bullets | `[ ]` | |
| D2 | Wave visualizer | Animates during recording and hides on stop | `[ ]` | |
| D3 | **`⌨ Type`** tab + **`Ctrl+Enter`** | Submits question and renders numbered bullets | `[ ]` | |
| D4 | Empty key warning | Shows friendly error without crashing if API key is blank | `[ ]` | |

---

## E. Live Call Mode — Dual Audio, Rate Limiter & Pause Handling (`S2`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| E1 | **`🎧 Live`** tab switch | Hides `#answerFeed`; `#livePanel` gets full vertical height with visible scrollbar | `[ ]` | |
| E2 | **`Mic (You)`** pill before live | Clickable: toggles `READY` ↔ `MUTED` | `[ ]` | |
| E3 | **`System (Other)`** pill before live | Clickable: toggles `READY` ↔ `MUTED` | `[ ]` | |
| E4 | **`● Start Live`** button | Auto-collapses Setup panel (`⚙`); enables Pause/Stop; red dot blinks | `[ ]` | |
| E5 | **`Mic (You)`** & **`System (Other)`** during live | Both remain clickable to mute/unmute on the fly | `[ ]` | |
| E6 | Dual transcript separation | Your voice renders blue **`YOU`**; computer audio renders green **`OTHER`** | `[ ]` | |
| E7 | 10s segments + Rate limit guard | No spam of 429 errors under Groq 10 RPM cap; shows calm countdown if limited | `[ ]` | |
| E8 | Silence / hallucination filtering | 15s silence produces NO bogus *"Thank you for watching."* lines | `[ ]` | |
| E9 | Same-speaker chunk merging (12s window) | Two consecutive `OTHER` chunks merge into **one** bubble in place | `[ ]` | |
| E10 | Incomplete-turn pause handling | Ends with `and` / `um...` / `around` → shows *`⏳ Waiting for speaker to finish…`* (~5.5s wait) | `[ ]` | |
| E11 | **`⏸ Pause` / `▶ Resume`** | Stops transcription cleanly while paused; resumes smoothly | `[ ]` | |
| E12 | **`⏹ Stop`** | Stops both streams, resets dot & buttons cleanly | `[ ]` | |
| E13 | **`🗑`** Clear transcript button | Clears transcript, Copilot card, and pending advice banner | `[ ]` | |

---

## F. Real-Time Live Copilot & Discovery Checklist (`S3` + R1 Polish)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| F1 | Mode dropdown (`Sales / Consultant`, `Meeting`, `Assistant`, `Interview`) | Switching mode changes analysis focus appropriately | `[ ]` | |
| F2 | **`Auto`** checkbox | ON by default; unchecking disables auto-analysis | `[ ]` | |
| F3 | **`💬 Say This Now`** placement | Always pinned at the **very top** of the Copilot card (1 crisp glanceable sentence) | `[ ]` | |
| F4 | **`Copy`** button on Say This Now | Copies suggested response to clipboard + status confirmation | `[ ]` | |
| F5 | **`🎯 Next Best Question`** | Displayed directly below `Say This Now` | `[ ]` | |
| F6 | **Discovery Checklist** chips | Shows `☑ Label: value` (green) for captured items and `☐ Label` (amber) for missing | `[ ]` | |
| F7 | Summary, Tone/Intent, Facts, Objections, Missing Info | Cleanly displayed and scrollable via `#liveScroll` | `[ ]` | |
| F8 | **`Updated HH:MM:SS`** timestamp | Visible at bottom of Copilot card | `[ ]` | |
| F9 | **Read-Lock (`YOU` does NOT overwrite)** | Reading `Say This Now` aloud logs `YOU:` bubble, card stays frozen | `[ ]` | |
| F10 | **Pending banner (`OTHER` update)** | Next `OTHER` turn stages **`✨ New advice ready — Click to update`** without overwriting | `[ ]` | |
| F11 | Click pending banner | Smoothly swaps in new advice & updates timestamp | `[ ]` | |
| F12 | Press **`Esc`** while banner visible | Dismisses pending banner cleanly | `[ ]` | |
| F13 | Manual **`✦ Advise`** button | Immediately re-analyzes using **both** `YOU` + `OTHER` (including extra info you added) | `[ ]` | |

---

## G. Post-Meeting Wrap-Up & Local History (`S4`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| G1 | **`✦ Wrap Up`** button (inside Live tab) | Generates notes & auto-switches to **`🗂 History`** detail view | `[ ]` | |
| G2 | Wrap-up with empty transcript | Shows friendly warning (*"No conversation transcript to wrap up yet."*) | `[ ]` | |
| G3 | Follow-Up Email Draft | Shows tailored **Subject** + **Body** with no hallucinated facts | `[ ]` | |
| G4 | **`Copy Email`** button | Copies `Subject + Body` to clipboard | `[ ]` | |
| G5 | Summary, Action Items, Commitments, Key Points | All populated accurately from the transcript | `[ ]` | |
| G6 | **`Copy Markdown`** button | Copies formatted Markdown export of full session | `[ ]` | |
| G7 | Local persistence across restart | Close & relaunch app → **`🗂 History`** still shows saved session | `[ ]` | |
| G8 | History search box | Filters saved sessions by title, mode, summary, email, or transcript text | `[ ]` | |
| G9 | **`← Back`** button | Returns cleanly to session list | `[ ]` | |
| G10 | **`Delete`** button (list & detail) | Permanently removes session from `%APPDATA%\interview-assistant\sessions.json` | `[ ]` | |

---

## H. Error Handling & Edge Cases

| ID | Scenario | Expected Result | Status | Notes |
|---|---|---|---|---|
| H1 | Invalid Groq API key | Clear error message shown; app stays responsive | `[ ]` | |
| H2 | Offline / network disconnected | Graceful error message; no unhandled crash | `[ ]` | |
| H3 | Model rejects strict JSON mode | `LLMService` automatically retries without `json_object` and succeeds | `[ ]` | |
| H4 | Corrupted `sessions.json` | `SessionStore` recovers cleanly to empty list without crashing | `[ ]` | |
| H5 | Long scrolling transcript + Copilot card | Smooth scrolling, no clipped bottom content | `[ ]` | |

---

## I. Solo Developer Simulation Script (PowerShell TTS = `OTHER`)

Use in a separate PowerShell window while **`🎧 Live`** is active:

```powershell
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer

# Turn 1 (Discovery facts)
$s.Speak("Hi, I want a 7 day trip in March. My budget is around one point five lakh. I like adventure and relaxation.")

# Turn 2 (Speak into your mic as YOU: read Say This Now + add "We offer a 10% group discount for 4+ travellers.")

# Turn 3 (Follow-up & constraint)
$s.Speak("We are four friends travelling together. Can you include rafting and a quiet resort?")
```

---

## J. R2.1 — Local Knowledge Base & Battlecards (`🧠 Brain → KB & Cards`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| J1 | **`+ Import File`** button | Opens native dialog for `.txt/.md/.json/.csv`; saves doc into `knowledge.json` | `[ ]` | |
| J2 | Manual **Save Doc** | Title + content saved locally and listed with `Del` button | `[ ]` | |
| J3 | **Add Battlecard** | Trigger + response + proof point saved locally | `[ ]` | |
| J4 | Live Call RAG grounding | During a call mentioning KB terms or battlecard triggers, Live Copilot incorporates exact facts & responses | `[ ]` | |
| J5 | Persistence & Delete | Restart app → docs & battlecards persist; `Del` removes permanently | `[ ]` | |

---

## K. R2.2 — Personal Memory & Profile (`🧠 Brain → Memory`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| K1 | Save Profile (`Name`, `Role`, `Company`, `Tone`) | Persists across app restarts in `memory.json` | `[ ]` | |
| K2 | Add & delete Personal Facts | Deduplicates case-insensitive entries; `Del` removes cleanly | `[ ]` | |
| K3 | Personalization in Wrap-Up Email | Follow-Up Email draft reflects your name, company, tone & facts | `[ ]` | |

---

## L. R2.3 — Adaptive Speech-Pause VAD (Live Call)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| L1 | Natural end-of-sentence pause | Segment closes after ~1.4s silence instead of waiting full 10s | `[ ]` | |
| L2 | Continuous long speech | Still caps cleanly at 10s max segment length (Whisper rate-limit safe) | `[ ]` | |

---

## M. R2.4 — 3-Tier Approval Gate, Email & Calendar (`🧠 Brain → Approve`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| M1 | **`Queue Draft`** on History email | Adds `T2 • pending` action; does NOT open mail client automatically | `[ ]` | |
| M2 | **`+ Calendar`** on History session | Adds `T1 • pending` `.ics` invite action | `[ ]` | |
| M3 | **`✓ Approve & Run`** | Opens `mailto:` draft or generated `.ics` calendar file; status becomes `executed` | `[ ]` | |
| M4 | **`✕ Reject`** | Marks action `rejected` without executing anything | `[ ]` | |

---

## N. R2.5 — Live Web Crawler & Fact-Grounded Research (`🧠 Brain → Web`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| N1 | Valid public URL + question | Crawls page, shows fact-grounded answer + source title, URL, timestamp & exact snippets | `[ ]` | |
| N2 | SSRF guard (`http://localhost`, `127.0.0.1`, `192.168.x.x`) | Blocked with clear error message | `[ ]` | |
| N3 | Unverifiable question | Explicitly states *"Could not verify from this page."* | `[ ]` | |

---

## O. R3 — Agentic JARVIS, Background Jobs, Deal Card & Voice Out (`🤖 Agent`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| O1 | Multi-tool command (`▶ Run`) | Chains tools (e.g. `search_kb` → `propose_email_draft`) and displays `🔧` tool badges + final answer | `[ ]` | |
| O2 | Non-blocking background execution | Switch to `🎧 Live` while job is `running` → title bar shows `⚙ 1` → finishes quietly as `✅ 1` without blocking call | `[ ]` | |
| O3 | Session isolation (`[Prev Session]`) | Clear/start a new call while an older job finished → old job stays tagged `[Prev Session]` and does NOT inject into new call | `[ ]` | |
| O4 | **`🔊 Speak Reply`** toggle | Speaks completed Agent answer aloud via local speech synthesis; does NOT speak during Live Call | `[ ]` | |
| O5 | **`💼 Deal Card`** form | Saves compact ~150-token CRM summary injected into Live Call without bloating prompts | `[ ]` | |

---

## P. R3.3 — Agnostic MCP Connector (`🧠 Brain → 🔌 MCP`)

| ID | Screen Element / Flow | Expected Result | Status | Notes |
|---|---|---|---|---|
| P1 | Connect any HTTP MCP URL (Jira, Teams, Slack, CRM, Custom) | Performs `initialize` + `tools/list`, lists discovered tool badges, and registers them into `🤖 Agent` | `[ ]` | |
| P2 | Auth header masking | Saved bearer token is masked (`••••••••`) in UI and never leaked | `[ ]` | |
| P3 | Disconnect / Reconnect / Delete | Disconnect unregisters tools from `Agent`; Delete removes server from disk | `[ ]` | |
| P4 | End-to-end Agent + MCP call | Ask `🤖 Agent` to query connected MCP tool → invokes `mcp_<name>__<tool>` and returns answer | `[ ]` | |

---

## Change Log

| Date | Version | Changes Added to UAT |
|---|---|---|
| 2027-01-02 | `v5.1.0` (R3.1–R3.3) | Added Sections O–P covering Agentic `ToolRegistry` + ReAct loop, session-scoped `BackgroundJobQueue`, title-bar job pill, Pre-Call CRM Deal Card, optional TTS voice reply, and Agnostic HTTP MCP Connector (`🔌 MCP`). |
| 2026-12-30 | `v5.0.0` (R2) | Added sections J–N covering Knowledge Base & Battlecards (RAG), Personal Memory & Profile, Adaptive VAD, 3-Tier Approval Gate + `.ics`/Email actions, and Fact-Grounded Web Research. |
| 2026-12-30 | `v4.0.0` (R1) | Initial comprehensive UAT checklist covering S1–S5 (Privacy, IPC hardening, Dual Audio, Rate Limiter, TurnDetector, Live Copilot, Discovery Checklist, Wrap-Up & Email Draft, Local History). |
