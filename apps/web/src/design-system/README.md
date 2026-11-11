# CTK Apps design system

Comic-panel / manga UI for the CTK Apps hub. **PrimeVue has been removed** — controls live under `controls/` and are registered globally with the old Prime names (`Button`, `InputText`, `Dialog`, …).

| Layer | Path |
|-------|------|
| Foundations | `style.css` tokens + `.ctk-*` utilities |
| Atoms / molecules / organisms / templates | as before |
| Controls | `controls/` — Button, Input*, Select*, Dialog, Menu, Toast, … |

Icons still use `primeicons` (`pi pi-*`) only.

```ts
import { AppShell, PageHeader, AppCard } from "../design-system";
```
