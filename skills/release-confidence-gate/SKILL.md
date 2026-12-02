---
name: release-confidence-gate
description: Evaluate Jira release readiness across Teamwork Graph, incidents, ADRs, and deploy signals, generate rollback plans, and stamp audited Go/Hold decisions.
---

# Release Confidence Gate Skill

Use this skill whenever an engineering team, release manager, or AI coding agent needs to determine whether a Jira issue or release is safe to ship into production.

## Procedure

1. **Compute Live Ship Confidence**
   - Invoke `analyze-blast-radius` with the target `issueKey`.
   - Inspect the returned `score` (0–100), `verdict` (`SHIP`, `CAUTION`, `HOLD`), `breakdown` across all 5 risk dimensions, and `teamworkGraph` signal count.

2. **Inspect Active Collisions**
   - If the score is below 80 or incident/blocker penalties are present, invoke `check-incident-overlap` for exact colliding P1/P2 bugs, unresolved blockers, parallel work items, and failed CI/CD deployment signals.

3. **Provide Concrete Mitigation & Rollback Steps**
   - Invoke `generate-rollback-plan` to produce a concrete pre-flight verification checklist, feature-flag kill-switch steps, and stakeholder escalation list.

4. **Audit Gate Decision (Only When Requested)**
   - If the user confirms a Go (`APPROVED`), Hold (`HOLD`), or Mitigated Override (`OVERRIDE`) with justification, invoke `record-ship-decision` so the decision and score snapshot are stamped onto the Jira issue and persisted in the release audit log.

## Output Standards

- Always lead with the numeric **Ship Confidence Score** and **Verdict badge**.
- Cite specific Jira issue keys, Confluence ADR titles, and deployment signal IDs — never invent unseen risks.
- End with the top 1–3 highest-impact actions that raise the confidence score above 80/100.
