# Live process pages: the contract

Each screen is one file, `pages/<id>.jsx`, with a default export:

```jsx
export default function Screen({ s, act, party, decider, go }) {}
```

- `s`: the shared simulation state (read `store.js`; never mutate it).
- `act(type, data)`: the only way to change it (see `reduce` in `store.js`).
- `party`: `'developer'` or `'rmc'`. `go(stageId)`: open another stage. The open stage is in the address, `#process/<id>`.
- `decider`: true for builder and qa, the only logins that may hold or release a payment (the same rule as the server).

Ids: overview, supplier, order, materials, procurement, dispatch, batching, quality, transit, arrival, pumping, lab, billing, rmc.

## Rules

- Own only your files: `pages/<id>.jsx`, optional `pages/<id>.css` (prefix every class with your id), and extra components in `parts/<id>-*.jsx`. Do not edit store.js, Life.jsx, styles.css, package.json or anything outside `life/`. If the store lacks something, keep it as local state and say so in your report. Do not commit.
- This is a working tool a developer and an RMC plant use daily, not a pitch. No marketing copy, no explanatory paragraphs, no "AI magic". Short plain labels, real figures from `s`, units everywhere.
- Look like the existing app: reuse classes from `../styles.css` (`head`, `card`, `scroll` + `table`, `chips`, `badge` + `green|red|amber|blue|grey`, `meter`, `metric`, `grid`, `actions`, `primary`, `danger`, `muted`, `code`, `timeline`) and its variables. Light theme, DM Sans, only sizes `--s1`..`--s5`, weights 500 and 700. No new colours, gradients, glows, glass, emoji or icon libraries.
- Interactive: the person can act and see the result. Every screen needs a sensible state for "this stage has not happened yet", with the button that makes it happen (the shell already offers "Fill in up to here").
- Smooth: animate only `transform` and `opacity` (or SVG attributes on a few elements). Respect `prefers-reduced-motion`. No timers faster than needed. 3D: one canvas, pixel ratio at most 1.5, render only while visible and something changes, dispose everything on unmount, and show the figures as HTML too.
- Accessible: real buttons and labels, keyboard reachable, never colour alone. Works at 360px wide with no page overflow.
- Offline and CSP `default-src 'self'`: no external tiles, fonts, models, CDNs or network calls.
- Estimates (water vs strength, traffic times) must be labelled as estimates. Rule-based recommendations must show their evidence.
