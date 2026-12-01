# FlowForge — The Commands of Zeus

A production-style single-page marketing site for a visual workflow automation and AI agent builder. Built as a hackathon project by team **sudo MakeUsWin**.

## Run locally

Requires Node.js 22 and pnpm.

```bash
pnpm install
pnpm dev
```

Then open the local URL printed by Vite. In Figma Make, the development server is managed automatically and changes hot reload in the preview.

## Commands

```bash
pnpm build   # production build
pnpm format  # format source files with oxfmt
```

## Implementation notes

- React 19, Vite, Tailwind CSS v4, Framer Motion, and Lucide icons.
- Shared design tokens and responsive component styling live in `src/index.css`.
- Product illustrations are built from inline SVG, CSS, and React—there are no screenshots or stock assets.
- React Router powers the shared site layout and client-side routes for product, documentation, company, account, legal, and application pages.
- Routes beyond the landing page intentionally render reusable placeholder content until their full page designs are requested.
- Workflow playback, prompt generation, sample analytics, and example workflows are illustrative UI demos. Phase labels distinguish current foundation from planned capabilities.
- Google Fonts are loaded from Google’s public CSS endpoint; local fallbacks are provided.
