# CTK Apps design system

Comic-panel / manga UI for the CTK Apps hub. **PrimeVue has been removed** — controls live under `controls/` and are registered globally with the old Prime names (`Button`, `InputText`, `Dialog`, …).

| Layer | Path |
|-------|------|
| Foundations | `style.css` tokens + `.ctk-*` utilities |
| Atoms / molecules / organisms / templates | as before |
| Controls | `controls/` — Button, Input*, Select*, Dialog, Menu, Toast, … |

Icons still use `primeicons` (`pi pi-*`) only.

Thai: stacks fall through to **Kanit** per glyph — no locale-specific components. Display titles should use weight **900** so Thai headlines keep shout energy (Bangers has no Thai glyphs).

```ts
import { AppShell, PageHeader, AppCard } from "../design-system";
```
