# LMS frontend

React 19 with Vite and Tailwind CSS 4.

```
npm install
npm run dev       # http://localhost:5173, expects the backend on http://localhost:8000
npm run lint
npm run build
```

`VITE_API_BASE_URL` in `.env` sets another address for the backend.

## How the interface is built

- `src/index.css` has the design: colours, type, corners, shadows, the dark look, and the classes for buttons, cards and fields.
  Only `slate`, `brand`, `emerald` (good), `amber` (needs attention) and `red` (a problem) exist as colours. Use
  `bg-surface` for panels, `bg-canvas` for the page and `border-line` for lines, so that the dark look works by itself.
- `src/components/ui` has the shared parts: `Button`, `Card`, `PageHeader`, `StatStrip`, `Badge`, `Tabs`, `Field`, `Notice`,
  `EmptyState`, `DataTable`, `RowMenu`, `Bars` and `toast`.
- `src/components/layout/AppShell.jsx` is the frame around every signed-in page.
- `src/student`, `src/faculty`, `src/parent` and `src/admin` hold the pages of each role.
