# BlastRadius — Privacy Policy & Security Architecture

**Effective Date:** December 1, 2026  
**Product:** BlastRadius — Release & Decision Confidence Engine for Jira, Confluence, Rovo & MCP  
**Hosting Platform:** Atlassian Forge ("Runs on Atlassian" serverless architecture)

---

## 1. Zero External Egress & Atlassian-Hosted Architecture
BlastRadius runs **100% natively on Atlassian Forge**. All backend logic executes inside Atlassian's serverless infrastructure (`nodejs22.x`), and all application data is stored strictly inside **Atlassian Forge Key-Value Storage (`@forge/kvs`)** isolated per customer cloud site.

- **No third-party servers:** BlastRadius does **not** transmit Jira issues, Confluence pages, user profiles, or Teamwork Graph relationships to any external database, third-party LLM provider, or analytics service.
- **Permission-respecting execution:** All Jira REST, Confluence REST, and Teamwork Graph GraphQL calls run strictly under `api.asUser()`, honoring Atlassian Access Control Lists (ACLs) and user permissions at all times.

## 2. Data Accessed & Stored
BlastRadius accesses the minimum Atlassian scopes needed to compute release confidence:
- **Jira (`read:jira-work`, `write:jira-work`, `read:jira-user`):** Reads issue summaries, components, labels, links, and active project bugs to compute blast radius; writes optional formatted Ship Confidence Gate comments when explicitly triggered by a user or Rovo agent.
- **Confluence (`read:confluence-content.summary`, `search:confluence`, `write:confluence-content`, `read:confluence-space.summary`):** Scans ADRs, RFCs, and Runbooks to detect architectural decision drift and rollback readiness.
- **Teamwork Graph (`read:graph:user:atlassian`, `read:graph:team:atlassian`, `read:graph:issue:jira`, `read:graph:page:confluence`):** Reads cross-product work and collaborator relationships to surface organizational context.
- **Forge Storage (`storage:app`):** Stores customer-ingested deployment/feature-flag signals, ADR acknowledgments, and Ship Gate decision audit entries scoped strictly to the installed site.

## 3. Data Retention & Deletion
- All stored signals and audit entries live inside the customer's Forge app storage and are automatically isolated and removed upon app uninstallation per Atlassian Forge data lifecycle policies.
- Demo records created by the optional 1-Click Demo Seeder can be permanently removed at any time via the in-app **Reset Demo** control.

## 4. Contact & Support
For privacy, security, or Marketplace support inquiries, open an issue on the project repository or contact the developer through the Atlassian Marketplace support portal.
