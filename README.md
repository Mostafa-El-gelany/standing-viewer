# ICPC-Style Codeforces Contest Resolver

A full-stack application that reproduces the **ICPC World Finals scoreboard resolver experience** for Codeforces contests. Enter a contest URL or ID, freeze the scoreboard, and reveal post-freeze submissions one by one with animated rank transitions, spotlight banners, sound effects, and a final winners' podium.

## Architecture

- **`shared/`**: Strict TypeScript domain types, Codeforces URL parser, pure ICPC scoring & freeze simulation engine, and a built-in sample contest dataset.
- **`backend/`**: Node.js + Express + TypeScript server providing:
  - Authenticated Codeforces API client with SHA-512 `apiSig` signing, rate-limit throttling, and TTL caching
  - Backend-only credential management (API secrets are never returned to the frontend or stored in browser storage)
  - `cheerio`-based HTML standings parser for group contests where Codeforces restricts `contest.standings` to group managers
- **`frontend/`**: React 19 + Vite + TypeScript + Tailwind CSS v4 + Framer Motion + Web Audio API sound synthesizer.

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```
2. (Optional) Configure Codeforces API credentials:
   ```bash
   cp .env.example .env
   ```
   Fill in `CF_API_KEY` and `CF_API_SECRET` if needed. You can also enter them temporarily in the Setup UI (held in backend memory only).
3. Start development servers (backend on `:3001`, frontend on `:5173`):
   ```bash
   npm run dev
   ```
4. Build and run tests:
   ```bash
   npm run build
   npm test
   ```

## Keyboard Shortcuts (Resolver Mode)

| Key | Action |
| --- | --- |
| `Space` / `→` | Reveal next submission |
| `←` | Step back |
| `P` | Play / Pause auto-reveal |
| `S` | Skip to next Accepted submission |
| `R` | Reset resolver |
| `M` | Mute / Unmute sound effects |
| `F` | Toggle fullscreen presentation mode |
