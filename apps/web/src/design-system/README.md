# Design system (Atomic Design)

Import from the barrel:

```ts
import { AppShell, PageHeader, AppCard, EmptyState } from "../design-system";
```

| Layer | Path | Role |
|-------|------|------|
| Foundations | `foundations/`, `style.css` `@theme` | Tokens (dark + `--color-paper-*`) |
| Atoms | `atoms/` | `TextEyebrow` |
| Molecules | `molecules/` | `PageHeader`, `AppCard`, `EmptyState`, `SectionTitle`, `DestinationCard` |
| Organisms | `organisms/` | `AppNav`, `RemoveGameModal` |
| Templates | `templates/` | `AppShell`, `AuthShell` |
| Pages | `views/` | Router screens — compose templates + data |

PrimeVue remains the source of interactive controls (Button, InputText, Dialog, …). Prefer semantic wrappers over reimplementing them.

Legacy shims live in `src/components/` and re-export organisms — prefer `design-system` imports.
