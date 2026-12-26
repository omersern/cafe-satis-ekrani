# Webbek WPOS Cafe Design System

## Direction

A calm, fast workspace for a cashier. Speed, legibility and few clicks win over decoration. Neutral surfaces; the accent only marks what is active, selected or primary.

## Foundations

- `src/components/arc/foundation.css` owns the Arc UI tokens (`--background`, `--surface`, `--foreground`, `--border`, `--accent`, `--danger`).
- `src/styles/app.css` is the only app stylesheet. There is no Tailwind.
- Shared pieces live in `src/components/ui/ui.jsx`; Arc components in `src/components/arc`.
- Themes: `html[data-theme=dark|light]`. Touch mode: `html[data-touch]`. Dark steps: `--app` 18% < `--background` (panels) 23% < `--surface` (cards) 28% < `--surface-muted` (controls) 33.5%; overrides sit at the end of `app.css`.
- Weights 400 and 500, sentence case, Turkish text, no em dashes.

## Layout

- `.app[data-pos=left|top|bottom|right]` holds the short sidebar, the page (`.main`), the side pane (`.pane`) and the notification bell.
- The remaining pages open from "Menü".
- At 820 px and below the sidebar becomes a bottom bar and the pane a sheet.
- Occupied tables are red toned; a table whose time is over is solid red.

## Motion

- `motion/react` with the presets in `src/components/arc/lib/motion-tokens.ts`.
- `prefers-reduced-motion` removes movement everywhere.
- The login animation is `src/components/ui/door.js`; keep `door-LICENSE.txt` next to it.

## Accessibility and keyboard

- Targets are at least 44 px. Focus rings show for keyboard use only.
- Color is never the only sign of a state.
- PIN screen: digits, Backspace, Escape/Delete (clear), Enter, arrows (change staff).
- Sale: Space opens payment. Payment: digits, comma, Backspace, Space (fill the remaining amount), Enter (take payment), Escape.
- Dialogs: Enter confirms, Escape closes the topmost one.

## Engineering rules

- Keep business logic, API calls, authentication and routes outside the design layer.
- Use tokens, not raw colors, in new components.
- React 18: components that receive a ref need `forwardRef`.
- Do not add a UI dependency unless React, CSS and the installed ones cannot do it.
- Build artifacts are created only when explicitly requested.
