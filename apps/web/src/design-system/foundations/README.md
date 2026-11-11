# Foundations

Semantic tokens live in `apps/web/src/style.css` (`@theme` + theme overrides).

| Token group | Use |
|-------------|-----|
| `--color-ink/panel/line/mist/foam/signal/ember` | Default dark app chrome |
| `--color-paper-*` | Light surfaces (ebook theme, discount, home ebook/bill tiles) |
| `--font-display` / `--font-body` / `--font-ebook` | Typography |

PrimeVue Aura preset (`primevue.ts`) owns interactive control chrome. Prefer wrapping Prime components over rebuilding atoms.

Layers above foundations:

1. **atoms** — single-purpose primitives (`TextEyebrow`)
2. **molecules** — composed UI (`PageHeader`, `AppCard`, `EmptyState`)
3. **organisms** — feature chrome (`AppNav`, modals)
4. **templates** — page frames (`AppShell`, `AuthShell`)
5. **pages** — `views/*` (router + data)
