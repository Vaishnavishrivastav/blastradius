---
name: adr-conflict-auditor
description: Audit a Jira feature or release against Confluence Architecture Decision Records (ADRs) and RFCs to surface superseded or conflicting engineering decisions before shipping.
---

# ADR Conflict Auditor Skill

Use this skill whenever a developer, architect, or coding agent wants to verify that an upcoming change does not contradict an active, recently updated, or superseded Confluence Architecture Decision Record (ADR).

## Procedure

1. **Scan Organizational Decisions**
   - Invoke `detect-adr-conflicts` with the `issueKey` (and optional `serviceTag` if auditing a specific microservice or component).
   - Examine any Confluence pages tagged or titled as ADRs/RFCs that are marked `Superseded`, `Deprecated`, `Draft`, or modified after the Jira issue was created.

2. **Cross-Check Release Blast Radius**
   - Invoke `analyze-blast-radius` to see how detected ADR drift impacts the overall Ship Confidence Score and which cross-team work items share the same component.

3. **Report Decision Drift Clearly**
   - List each conflicting or stale ADR with its title, status, last-updated date, and exact reason it affects the change.
   - Recommend whether the engineer should update the implementation to follow the new ADR, link an updated design review, or confirm acknowledgment before merging.
