# BlastRadius — Organizational Release & Decision Confidence Engine

> **Codegeist 2026: Build with context. Ship with confidence.**  
> **Category:** Apps for Software Teams  
> **Bonus Prizes Targeted:** Best Agents (Rovo) · Best App with Atlassian MCP · Best Teamwork Graph Integration · Best Marketplace Published App

---

## What BlastRadius Does

Engineering teams rarely break production because unit tests fail—they break production because **organizational context is fragmented across Jira, Confluence, Incidents, and CI/CD pipelines**.

**BlastRadius** is a pre-ship **Release & Decision Confidence Gate** built natively on Atlassian Forge. Before a team ships a feature or release, BlastRadius traverses **Atlassian Teamwork Graph**, **Jira issues & blockers**, **Confluence Architecture Decision Records (ADRs) & Runbooks**, and **external CI/CD & feature-flag signals** to compute a live, deterministic **Ship Confidence Score (0–100)** and interactive **Blast-Radius Context Graph**.

### 5-Factor Deterministic Confidence Engine
1. **Incident & Bug Collision (up to -30 pts):** Detects active P0/P1 incidents and high-severity bugs touching overlapping services/components.
2. **ADR & Decision Drift (up to -25 pts):** Flags Confluence Architecture Decision Records / RFCs marked `Superseded`, `Deprecated`, or updated after the Jira issue was created without acknowledgment.
3. **Cross-Team Blast Radius & Blockers (up to -20 pts):** Detects unresolved `Blocks` links and parallel squad tickets modifying the same service boundary.
4. **Runbook & Rollback Readiness (up to -15 pts):** Verifies whether high-risk changes have a matching Confluence rollback runbook or rollback checklist.
5. **External Deployment & Owner Risk (up to -10 pts):** Incorporates live external CI/CD staging failures, degraded canary feature flags (via Forge KVS), and overloaded/unassigned owners.

---

## Surfaces & 2026 Forge Capabilities

- **Jira Issue Panel (`jira:issuePanel`)** — Live radial Ship Confidence Gauge, interactive SVG Blast-Radius Context Graph, 5-factor breakdown, 1-click ADR acknowledgment, Rollback Plan generator, and Audited Ship Decision stamping.
- **Jira Project War-Room (`jira:projectPage`)** — Project-wide Release Readiness Queue ranked riskiest-first, interactive graph inspector, live External CI/CD Signal Simulator, Audit Log, and **1-Click Demo Scenario Seeder + Reset**.
- **Atlassian Teamwork Graph (`api.asUser().requestTeamworkGraph`)** — Queries live user work items and collaborator relationships via GraphQL with graceful diagnostic telemetry.
- **Rovo Agent (`rovo:agent`) — *BlastRadius Release Officer*** — Assignable / `@mentionable` AI teammate that evaluates release risk, flags ADR drift, generates rollback plans, and stamps audited Go/Hold decisions.
- **Reusable Rovo Skills (`rovo:skill`)** — `release-confidence-gate` and `adr-conflict-auditor` (`SKILL.md` packages) reusable by any Rovo Studio agent.
- **Forge MCP Server (`rovo:mcp`) — *BlastRadius MCP*** — Exposes all 5 backend actions (`analyze-blast-radius`, `detect-adr-conflicts`, `check-incident-overlap`, `generate-rollback-plan`, `record-ship-decision`) to Rovo Studio and external MCP clients (Cursor, Claude Desktop, VS Code).

---

## Quick Start (Deploy & Test in 5 Minutes)

```powershell
# 1. Authenticate & provision free Enterprise demo site (Jira + Confluence + Rovo)
forge login
forge site provision

# 2. Build Custom UI
cd blastradius
npm --prefix static/blastradius-ui run build

# 3. Register your unique Forge App ID, deploy, and install onto your demo site
forge register
forge deploy
forge install --demo-site
```

### 60-Second Judge Walkthrough
1. Open any Jira project → click **BlastRadius War-Room** in the left sidebar.
2. Click **⚡ Load Demo Scenario** (seeds a realistic *Checkout Payment Gateway v3* release with an active P1 incident, superseded ADR-014, hard blocking ticket, parallel squad ticket, and failed staging build).
3. Inspect the **HOLD** score and interactive **Blast-Radius Context Graph** (click any node to inspect details & jump straight to the issue/ADR).
4. Click **Acknowledge ADR & Recalculate**, ingest/remove an external deployment signal, generate a **Pre-Flight & Rollback Plan**, and **Record Ship Decision** (stamps both the Audit Log and a formatted Jira comment).
5. Open **Rovo Chat** and ask **@BlastRadius Release Officer**: *"Is this ticket safe to ship right now?"* or invoke `analyze-blast-radius` via **BlastRadius MCP**.
6. Click **Reset Demo** anytime to cleanly delete seeded demo records.
