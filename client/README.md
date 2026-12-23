# AI Code Reviewer — Frontend

The React client provides the authenticated code review workspace, Monaco editor,
review results, complexity comparison, dashboard, history and GitHub import.

For the full project overview, architecture, API reference and backend setup,
see the [main README](../README.md).

## Local development

Requirements: Node.js 22, npm, and a running AI Code Reviewer backend.
From the repository root:

```bash
cd client
npm ci
```

Copy `.env.example` to `.env`:

```bash
# macOS / Linux / Git Bash
cp .env.example .env
```

```cmd
:: Windows Command Prompt
copy .env.example .env
```

Set the API base URL in `client/.env`:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Start the development server:

```bash
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`).
Never put server credentials or AI API keys in frontend environment variables.

## Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite's development server |
| `npm test` | Run frontend utility tests with the Node.js test runner |
| `npm run lint` | Run Oxlint |
| `npm run build` | Create the production bundle in `dist/` |
| `npm run preview` | Preview the production bundle locally |

## Structure

| Directory | Responsibility |
| --- | --- |
| `src/pages/` | Review, dashboard, history, GitHub import and authentication pages |
| `src/components/` | Monaco editor, review results, complexity and code comparison, layout |
| `src/context/` | Authentication state |
| `src/services/` | REST API clients |
| `src/utils/` | Editor and comparison helpers |
| `tests/` | Frontend utility tests |

## Deployment

Set `VITE_API_BASE_URL` to the deployed backend URL ending in `/api`
before the production build. The client depends on the shared input
validation package at `../server/review-input`; keep the complete repository
available during dependency installation and build.

The app uses React Router and needs SPA fallback routing on the hosting
platform for direct visits to client-side routes.
