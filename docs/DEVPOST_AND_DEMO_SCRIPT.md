# BlastRadius — Winning Devpost Submission & 4-Minute YouTube Demo Script

> **Hackathon:** Codegeist 2026: Build with context. Ship with confidence.  
> **Primary Category:** Apps for Software Teams  
> **Bonus Prizes Checked:**
> - [x] Best Agents — Rovo/Assignable agents (`rovo:agent`, `rovo:skill`, `action`)
> - [x] Best app with Atlassian MCP (`rovo:mcp`)
> - [x] Best apps with Teamwork Graph integration (`api.asUser().requestTeamworkGraph`)
> - [x] Best Marketplace published app (Marketplace review ticket / listing URL)

---

## 4-Minute YouTube Demo Script (Optimized for 20/20 Presentation Score)

### 0:00 – 0:35 | The Hook (Real Problem, Zero Fluff)
- **Visual:** Split screen — green CI/CD pipeline ("All 412 unit tests passed!") suddenly cutting to a PagerDuty/Jira outage alert.
- **Narration:** *"Engineering teams don't break production because unit tests fail. They break production because **organizational context is invisible**—an active P1 incident on the same service, a Confluence ADR that deprecated your callback pattern three days ago, or another squad refactoring the exact same API. Meet **BlastRadius**—a native Atlassian Forge app that turns connected context into a live **Ship Confidence Gate**."*

### 0:35 – 1:45 | Live Jira Release War-Room & Interactive Blast-Radius Graph
- **Visual:** Open Jira Project -> **BlastRadius War-Room** -> click **⚡ Load Demo Scenario** (or show pre-loaded *Checkout Payment Gateway v3* release).
- **Show live:**
  1. Executive KPI ribbon (`Avg Confidence`, `HOLD`, `CAUTION`, `SHIP`, and live **Teamwork Graph** badge).
  2. Click the risky release ticket (`Migrate Checkout API to Payment Gateway v3` — **Score: 22/100 · HOLD RELEASE**).
  3. Point out the **5-Factor Deterministic Risk Breakdown**: Active P1 Incident (-20), Superseded Confluence ADR-014 (-20), Unresolved Blocker (-12), Parallel Squad Work (-4), Missing Runbook (-15), Failed Staging Build (-8).
  4. Click pulsing red & amber nodes in the **Interactive Blast-Radius SVG Graph** to show the Node Inspector and live cross-product links.

### 1:45 – 2:35 | Live Context Remediation (Watch the Score Jump!)
- **Visual:** Right inside the live app:
  1. Click **Acknowledge ADR & Recalculate** on `ADR-014` → watch the confidence gauge animate upward live!
  2. In the **External CI/CD Signal Feed**, ingest a `healthy` staging build or remove the failing staging signal → watch the Blast-Radius Graph turn green on that edge!
  3. Click **Generate Rollback Plan** → show tailored Pre-Flight & Canary Kill-Switch Markdown checklist.
  4. Click **Record Ship Decision** → stamp `HOLD` with rationale → switch to the Jira issue tab to show the formatted **BlastRadius Ship Confidence Gate** comment posted automatically!

### 2:35 – 3:30 | Bonus Prizes Live: Rovo Agent, Reusable Skills & Atlassian MCP Server
- **Visual:**
  1. Open **Rovo Chat** on the Jira issue → invoke **@BlastRadius Release Officer**: *"Is this ticket safe to ship right now, and what ADR conflicts exist?"*
  2. Show the agent calling our live `analyze-blast-radius` and `detect-adr-conflicts` Forge actions and returning exact evidence-backed guidance.
  3. Briefly show `manifest.yml` highlighting our **2 reusable `rovo:skill` packages** (`release-confidence-gate`, `adr-conflict-auditor`), **`rovo:mcp` server** (*BlastRadius MCP* exposing all 5 tools to Cursor/Claude/Rovo Studio), and **`requestTeamworkGraph`** GraphQL integration.

### 3:30 – 4:10 | Architecture, Security & Marketplace Readiness
- **Visual:** Clean architecture diagram + Atlassian Marketplace listing / review ticket.
- **Narration:** *"BlastRadius runs 100% on Atlassian Forge with zero external servers, zero paid LLM costs, strict user-scoped permissions, and a 1-click Demo Seeder so anyone can evaluate it in 60 seconds. With BlastRadius, teams don't just build with context—they **ship with confidence**."*

---

## Devpost Written Explanation Highlights (Judge-Friendly)
- **Built With:** Atlassian Forge (`nodejs22.x`), Atlassian Teamwork Graph GraphQL API (`requestTeamworkGraph`), Atlassian Rovo (`rovo:agent`, `rovo:skill`, `action`), Atlassian MCP (`rovo:mcp`), Forge Custom UI (React 18 + Vite), Forge KVS (`@forge/kvs`), Jira REST API v3, Confluence REST API.
- **Judge Testing Instructions:** Install via the provided Forge Installation Link on any Jira Cloud site (with optional Confluence & Rovo). Open **BlastRadius War-Room** in any project's sidebar and click **⚡ Load Demo Scenario** to test the full end-to-end release crisis, interactive graph, ADR acknowledgment, external deploy signals, rollback plan, and audited Jira gate comments in 60 seconds.
