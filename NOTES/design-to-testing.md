# Design -> Testing
Design system rollout changed markup/copy on purpose. Full e2e run after the change: 63 passed (incl. axe on acme + globex).
No existing test is broken. Things that changed that tests could newly rely on:
- Flights/Trains/Planner pages are now disabled search-panel + filter-column previews with "Coming soon" copy; `module-*` testids kept.
- Home module cards now have a "Coming soon" badge; footer is now a 3-column block (links duplicated from nav; use testids, not text, for Flights/Terms etc.).
- Agency Branding tab headings changed ("Branding" h2 -> "Brand" etc.), Modules tab shows a status badge per module; all testids kept.
- Header nav collapses behind a `nav-toggle` button at <=720px (nav links stay in DOM, hidden by CSS on mobile only).
- Suggested new tests: stub pages have no enabled inputs/buttons; mobile (390px) axe pass.

## Admin redesign + desktop-first pass (2nd round)
Full e2e after changes: 67 passed (incl. admin-console and a11y specs). No test edited.
- admin-console.spec "suspend then activate": `tenant-suspend`/`tenant-activate` are now a role=switch button in the row; testid flips with tenant state, so the existing clicks still work (no test change needed).
- `tab-audit`/`tab-tenants` are now SideNav buttons (not role=tab); clicks unaffected.
- Tenant list shows 25 rows + "Show more" and a search box (rows are not hidden silently: "Showing X of Y"). New tenants sort first (createdAt desc), so `tenant-row[data-slug]` lookups right after create still work; a test hunting an old tenant must use `tenant-search`.
- `admin-config-json` is read-only now (visual form replaces the textarea).
