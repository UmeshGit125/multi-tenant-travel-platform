# Design -> Lead
- No packages/config changes needed. New derived tokens live in apps/web/src/lib/theme.ts: --color-on-primary, --color-primary-text (primary adjusted to 4.5:1 on bg, primary tint and surface tint). Surface/border/soft tints are color-mix in packages/ui/src/styles.css. Muted now also guarantees 4.5:1 on the surface tint.
- Admin console is unthemed (platform defaults from styles.css); same components.
- Dev server on :3100 left running (background).
