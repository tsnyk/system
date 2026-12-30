# UI

How the pages are built, and what to use for new ones.

- Components: shadcn/ui (`pnpm exec shadcn add <name>`).
- Icons: [Keyline](https://keylineicons.com) by default, [Coolicons](https://coolicons.cool) for
  what it lacks: `pnpm exec shadcn add @keyline/<name>` or `@coolicons/<name>`, then export it from
  `src/components/icons/index.ts`. The shadcn CLI writes new components with `lucide-react` imports;
  change those to `@/components/icons`.
- Look: liquid glass over a softly glowing page. `glass` for the header, search, sidebar and floating
  buttons; `glass-strong` for what opens over the page (sheets, dialogs, menus). Cards let a little of the page
  through, without blur. Controls have lit edges, a highlight below the mouse, and give way when pressed
  (`liquid-light`, `liquid-press`). Tables stay solid.
- `<LiquidGlass>` in the root layout bends the background at the edges of glass (at most 12 at a time). Only
  Chrome and Edge on a computer can do that; other browsers and phones show the frosted glass. "Reduce
  transparency" makes glass opaque, "reduce motion" keeps buttons still.
- Sliders: `Slider` in `@/components/ui/slider`.
  Build pages from `@/components/shell/page` (PageHeader, Filters, CardGrid, DetailLayout, FormLayout,
  empty/error/loading states).
- Each app sets `accentHue` (OKLCH hue) in the registry and keeps an original background motif and
  logo in `src/apps/<slug>/motif.tsx`. `accentScope()` in `@/components/shell/app-mark` re-tints
  a subtree. The dashboard, system pages and public pages use the colour set on `/-/customization`
  (any hex, `src/system/accent.ts` keeps it readable in both modes), a violet by default.
  A chosen colour also replaces the `accentHue` of every app.
- Corners: `rounded-sm` badge 6px, `rounded-lg` input/tabs 10px, `rounded-xl` menu 14px,
  `rounded-2xl` card 18px, `rounded-3xl` sidebar/sheet/dialog 24px, `rounded-full` buttons, header,
  search. Type: `type-title`, `type-section`, `type-card-title`, `type-body`, `type-caption`.
- Fonts: Poppins (Google Fonts) for text, Geist Mono (Vercel) for code. Poppins has no Thai letters,
  so Thai text uses IBM Plex Sans Thai.
