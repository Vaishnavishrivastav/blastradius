# BlastRadius — Atlassian Marketplace Listing Kit

Use this ready-to-paste kit when submitting BlastRadius to the **Atlassian Marketplace** (via [developer.atlassian.com/console/myapps](https://developer.atlassian.com/console/myapps) -> Distribution -> Share / Publish to Marketplace) to qualify for the **Best Marketplace Published App (\$1,500)** bonus prize.

---

## Listing Copy

- **App Name:** BlastRadius — Ship Confidence & Context Gate
- **Tagline (max 120 chars):** Know what your release will break before you ship. Live Teamwork Graph confidence score, Rovo Release Officer & MCP.
- **Category:** DevOps / Release Management / AI & Rovo Agents
- **Pricing Model:** Free (Runs on Atlassian Forge)
- **Built on Forge / Runs on Atlassian:** Yes — 100% Forge serverless, zero external data egress.

### Key Highlights (3 Cards for Marketplace Page)

1. **Deterministic 0–100 Ship Confidence Score & Interactive Blast-Radius Graph**  
   Instantly surface hidden release blockers CI/CD pipelines miss: colliding P1 incidents, superseded Confluence ADRs, unresolved cross-team blockers, missing rollback runbooks, and failing staging signals—all in an interactive concentric graph inside Jira.

2. **Assignable Rovo Release Officer Agent + Reusable Rovo Skills**  
   Ask `@BlastRadius Release Officer` in Rovo Chat *"Is this ticket safe to ship?"* to audit ADR conflicts, check incident overlap, generate tailored pre-flight & rollback checklists, and stamp audited Go/Hold decisions onto Jira issues. Includes two reusable `rovo:skill` packages any Rovo Studio agent can adopt.

3. **Native Atlassian MCP Server (`BlastRadius MCP`)**  
   Expose all 5 BlastRadius context & ship-gate tools over Model Context Protocol so developers using Cursor, Claude Desktop, VS Code, or Rovo Studio get real-time organizational blast-radius checks *while writing code*.

---

## Pre-Submission Checklist (Complete by Day 14 — Dec 14, 2026)

1. Deploy production environment: `forge deploy -e production`
2. Enable **Sharing** in Developer Console (`Distribution -> Sharing -> Enable`) to get your **Devpost Judge Installation Link** immediately!
3. Capture 3 crisp screenshots (1920x1080) from your live demo site:
   - Screenshot 1: **BlastRadius Release War-Room** showing the interactive Blast-Radius Graph + HOLD/SHIP leaderboard.
   - Screenshot 2: **Jira Issue Panel** showing the radial Confidence Gauge, 5-factor breakdown, and ADR Acknowledge button.
   - Screenshot 3: **Rovo Chat** with `@BlastRadius Release Officer` returning live blast-radius analysis & rollback checklist.
4. Host `docs/PRIVACY_POLICY.md` publicly (e.g., public GitHub repo README/link) and paste that URL in the Marketplace listing Privacy Policy field.
5. Submit app for Marketplace Review → save the **Marketplace Review Ticket URL (AMKT-XXXX)** or live listing URL to attach to your Devpost submission!
