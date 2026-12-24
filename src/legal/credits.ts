export interface Credit {
  name: string
  url: string
  use: string
  license?: string
  /** npm packages this entry covers; tests check that none from package.json is missing. */
  packages?: string[]
}

export const CREDITS: { title: string; items: Credit[] }[] = [
  {
    title: 'Foundation',
    items: [
      { name: 'Next.js', url: 'https://nextjs.org', use: 'Web framework', license: 'MIT', packages: ['next'] },
      { name: 'React', url: 'https://react.dev', use: 'User interface', license: 'MIT', packages: ['react', 'react-dom'] },
      { name: 'TypeScript', url: 'https://www.typescriptlang.org', use: 'Programming language', license: 'Apache-2.0', packages: ['typescript', '@types/node', '@types/pg', '@types/react', '@types/react-dom'] },
      { name: 'Node.js', url: 'https://nodejs.org', use: 'Runs the server', license: 'MIT' },
      { name: 'PostgreSQL', url: 'https://www.postgresql.org', use: 'Database', license: 'PostgreSQL' },
      { name: 'node-postgres', url: 'https://node-postgres.com', use: 'Database client', license: 'MIT', packages: ['pg'] },
      { name: 'Zod', url: 'https://zod.dev', use: 'Checks incoming data', license: 'MIT', packages: ['zod'] },
      { name: 'Clerk', url: 'https://clerk.com', use: 'Sign-in', license: 'MIT', packages: ['@clerk/backend', '@clerk/nextjs', '@clerk/ui'] },
    ],
  },
  {
    title: 'Design',
    items: [
      { name: 'shadcn/ui', url: 'https://ui.shadcn.com', use: 'Interface components', license: 'MIT', packages: ['shadcn', 'cn'] },
      { name: 'Base UI', url: 'https://base-ui.com', use: 'Accessible building blocks', license: 'MIT', packages: ['@base-ui/react'] },
      { name: 'Keyline Icons', url: 'https://keylineicons.com', use: 'Icons', license: 'MIT' },
      { name: 'Coolicons', url: 'https://coolicons.cool', use: 'Icons', license: 'MIT' },
      { name: 'Poppins', url: 'https://fonts.google.com/specimen/Poppins', use: 'Text font', license: 'OFL-1.1' },
      { name: 'Geist Mono', url: 'https://vercel.com/font', use: 'Code font', license: 'OFL-1.1', packages: ['geist'] },
      { name: 'IBM Plex Sans Thai', url: 'https://fonts.google.com/specimen/IBM+Plex+Sans+Thai', use: 'Thai font', license: 'OFL-1.1' },
      { name: 'Tailwind CSS', url: 'https://tailwindcss.com', use: 'Styling', license: 'MIT', packages: ['tailwindcss', '@tailwindcss/postcss'] },
      { name: 'tw-animate-css', url: 'https://github.com/Wombosvideo/tw-animate-css', use: 'Animations', license: 'MIT', packages: ['tw-animate-css'] },
      { name: 'Motion', url: 'https://motion.dev', use: 'Animations', license: 'MIT', packages: ['motion'] },
      { name: 'Animate UI', url: 'https://animate-ui.com', use: 'Animated progress and numbers' },
      { name: 'ReUI', url: 'https://reui.io', use: 'Badges' },
      { name: 'cva', url: 'https://cva.style', use: 'Component variants', license: 'Apache-2.0', packages: ['class-variance-authority'] },
      { name: 'cmdk', url: 'https://github.com/pacocoursey/cmdk', use: '“Jump to” menu', license: 'MIT', packages: ['cmdk'] },
      { name: 'Sonner', url: 'https://sonner.emilkowal.ski', use: 'Notifications', license: 'MIT', packages: ['sonner'] },
      { name: 'next-themes', url: 'https://github.com/pacocoursey/next-themes', use: 'Light and dark theme', license: 'MIT', packages: ['next-themes'] },
      { name: 'React DayPicker', url: 'https://daypicker.dev', use: 'Calendar', license: 'MIT', packages: ['react-day-picker'] },
    ],
  },
  {
    title: 'Content and data',
    items: [
      { name: 'Payload', url: 'https://payloadcms.com', use: 'Content management', license: 'MIT', packages: ['payload', '@payloadcms/db-postgres', '@payloadcms/next', '@payloadcms/richtext-lexical', '@payloadcms/ui'] },
      { name: 'Lexical', url: 'https://lexical.dev', use: 'Text editor', license: 'MIT', packages: ['lexical', '@lexical/list', '@lexical/markdown', '@lexical/react', '@lexical/rich-text', '@lexical/selection', '@lexical/utils'] },
      { name: 'TanStack Table', url: 'https://tanstack.com/table', use: 'Tables', license: 'MIT', packages: ['@tanstack/react-table'] },
      { name: 'React Hook Form', url: 'https://react-hook-form.com', use: 'Forms', license: 'MIT', packages: ['react-hook-form', '@hookform/resolvers'] },
      { name: 'zxing-wasm', url: 'https://github.com/Sec-ant/zxing-wasm', use: 'Barcode scanner', license: 'MIT', packages: ['zxing-wasm'] },
      { name: 'unpdf', url: 'https://github.com/unjs/unpdf', use: 'Reads bank statements', license: 'MIT', packages: ['unpdf'] },
      { name: 'MapLibre GL JS', url: 'https://maplibre.org', use: 'Map in Immich', license: 'BSD-3-Clause', packages: ['maplibre-gl'] },
      { name: 'sharp', url: 'https://sharp.pixelplumbing.com', use: 'Image processing', license: 'Apache-2.0', packages: ['sharp'] },
      { name: 'isomorphic-git', url: 'https://isomorphic-git.org', use: 'Git backups', license: 'MIT', packages: ['isomorphic-git'] },
      { name: 'date-fns', url: 'https://date-fns.org', use: 'Dates', license: 'MIT', packages: ['date-fns'] },
      { name: 'GraphQL.js', url: 'https://github.com/graphql/graphql-js', use: 'Needed by Payload', license: 'MIT', packages: ['graphql'] },
    ],
  },
  {
    title: 'Outside services',
    items: [
      { name: 'SE-ED', url: 'https://www.se-ed.com', use: 'Book details' },
      { name: 'Naiin (นายอินทร์)', url: 'https://www.naiin.com', use: 'Book details' },
      { name: 'Phoenix Next', url: 'https://www.phoenixnext.com', use: 'Book details' },
      { name: 'Open Library', url: 'https://openlibrary.org', use: 'Book details' },
      { name: 'Google Books', url: 'https://books.google.com', use: 'Book details' },
      { name: 'Crossref', url: 'https://www.crossref.org', use: 'Scholarly book details' },
      { name: 'animate Bangkok', url: 'https://animatebkk-online.com', use: 'Item details' },
      { name: 'animate International', url: 'https://www.animate.shop', use: 'Item details' },
      { name: 'UPCitemdb', url: 'https://www.upcitemdb.com', use: 'Item details' },
      { name: 'Immich map tiles, OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', use: 'Map in Immich' },
      { name: 'Gemini', url: 'https://ai.google.dev', use: 'Translations in the CMS, tags in Books' },
    ],
  },
  {
    title: 'Building and running',
    items: [
      { name: 'Docker', url: 'https://www.docker.com', use: 'Containers' },
      { name: 'Caddy', url: 'https://caddyserver.com', use: 'Web server', license: 'Apache-2.0' },
      { name: 'Cloudflare Tunnel', url: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/', use: 'Connection to the internet' },
      { name: 'systemd', url: 'https://systemd.io', use: 'State of the services on this machine', license: 'LGPL-2.1-or-later' },
      { name: 'smartmontools', url: 'https://www.smartmontools.org', use: 'Health of the disks', license: 'GPL-2.0-or-later' },
      { name: 'GitHub Actions', url: 'https://github.com/features/actions', use: 'Builds and checks' },
      { name: 'pnpm', url: 'https://pnpm.io', use: 'Package manager', license: 'MIT' },
      { name: 'Vitest', url: 'https://vitest.dev', use: 'Tests', license: 'MIT', packages: ['vitest', 'vite-tsconfig-paths'] },
      { name: 'Testing Library', url: 'https://testing-library.com', use: 'Interface tests', license: 'MIT', packages: ['@testing-library/react', '@testing-library/user-event'] },
      { name: 'Happy DOM', url: 'https://github.com/capricorn86/happy-dom', use: 'Interface tests', license: 'MIT', packages: ['happy-dom'] },
      { name: 'ESLint', url: 'https://eslint.org', use: 'Code checks', license: 'MIT', packages: ['eslint', 'eslint-config-next'] },
      { name: 'Prettier', url: 'https://prettier.io', use: 'Code formatting', license: 'MIT', packages: ['prettier'] },
      { name: 'tsx', url: 'https://tsx.hirok.io', use: 'Runs scripts', license: 'MIT', packages: ['tsx'] },
      { name: 'jose', url: 'https://github.com/panva/jose', use: 'Sign-in tests', license: 'MIT', packages: ['jose'] },
      { name: 'dotenv', url: 'https://github.com/motdotla/dotenv', use: 'Settings in development', license: 'BSD-2-Clause', packages: ['dotenv'] },
      { name: 'cross-env', url: 'https://github.com/kentcdodds/cross-env', use: 'Settings in scripts', license: 'MIT', packages: ['cross-env'] },
      { name: 'Claude Code', url: 'https://claude.com/claude-code', use: 'Helped write the code' },
    ],
  },
]
