<div align="center">

# AI Code Reviewer

### AI-Powered Code Analysis & Intelligent Code Improvement

An intelligent full-stack code review platform that helps developers
identify bugs, detect security vulnerabilities, analyse algorithmic
complexity and improve code quality using Artificial Intelligence.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-5-000000?style=for-the-badge&logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-000000?style=for-the-badge&logo=ollama&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
[![CI](https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER/actions/workflows/ci.yml)

[![GitHub](https://img.shields.io/badge/Source_Code-GitHub-181717?style=for-the-badge&logo=github)](https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER)

[![Live Demo](https://img.shields.io/badge/Live_Demo-Open_App-0F766E?style=for-the-badge&logo=vercel)](https://ai-code-reviewer-beta-five.vercel.app/)

</div>

---

## Overview

AI Code Reviewer is a full-stack MERN application designed to
simplify and enhance the software development process through
AI-powered code analysis.

Developers can paste source code or import files directly from
public GitHub repositories to receive structured feedback,
actionable improvements, complexity analysis and a comprehensive
code quality score.

Unlike a basic AI chatbot, the application combines AI-generated
findings with server-side validation, weighted scoring,
authentication, persistent review history and an interactive
code editing experience.

---

## Table of Contents

- [Key Features](#key-features)
- [Supported Languages](#supported-languages)
- [AI Engine](#ai-engine)
- [Engineering Highlights](#engineering-highlights)
- [System Architecture](#system-architecture)
- [Code Scoring System](#code-scoring-system)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Testing and CI/CD](#testing-and-cicd)
- [Project Structure](#project-structure)
- [Security](#security)
- [Deployment](#deployment)
- [Known Limitations](#known-limitations)
- [Future Enhancements](#future-enhancements)
- [Author](#author)

---

## Key Features

### AI-Powered Code Review

- AI-assisted identification of potential bugs and logical errors.
- Identification of potential security issues.
- Performance optimisation recommendations.
- Code readability and maintainability analysis.
- Categorised findings with severity levels.
- Detailed explanations and actionable fixes.

### Intelligent Code Scoring

- Overall code quality score out of 100.
- Weighted evaluation across five quality categories.
- Server-side score calculation.
- Structured breakdown of strengths and weaknesses.

### Complexity Analysis

- Estimated time complexity.
- Estimated space complexity.
- Comparison between original and suggested code.
- Algorithmic optimisation recommendations.

### Suggested Code Generation

- AI-generated improved code.
- Side-by-side and inline code comparison with selectable change blocks.
- Preview, copy, or explicitly load selected changes into the editor.
- Restore the original draft before making further edits or reviewing again.
- One-click code copying.
- On-demand generation when suggested code is unavailable.
- Suggested code generation from saved review history.
- Automatic retry for supported generation failures.
- Targeted improvements for larger source files.

### Exportable Review Reports

- Download PDF or Markdown reports from fresh reviews (including guest mode) and saved History reviews.
- Includes recorded quality scores, severity-prioritized findings, rule/AI sources, recommendations, and available complexity estimates.
- Original code and the full AI suggestion are separate, opt-in attachments. Review text can still contain sensitive details; verify before sharing.
- Reports are assembled locally in the browser (PDF libraries and fonts load only when needed), without extra AI requests or database writes. A native Print / Save PDF fallback is available when the bundled fonts cannot render particular characters.

### Interactive Code Editor

- Monaco Editor integration.
- Language-specific syntax highlighting.
- Issue highlighting.
- Jump-to-line navigation.
- Word wrapping.
- Duplicate code paste detection.
- Improved editor readability.

### Smart Input Validation

- Non-code input detection.
- Unsupported language rejection.
- Programming language mismatch detection.
- Client-side and server-side validation.
- Handling of larger and more complex source code.

### GitHub Integration

- Import source code from public GitHub repositories.
- Browse up to 12 source files.
- Select individual files for AI-powered review.
- Review repository code without manually copying files.
- **Automatic pull request review:** a repository workflow checks added/modified lines using the hybrid engine for JavaScript, TypeScript and Python and AI for the other supported languages. GitHub receives an advisory review with inline comments and a findings summary.

#### Enable automatic pull request reviews

1. Sign into the deployed AI Code Reviewer and open **GitHub**.
2. Enter your repository and authorize the review service and its configured AI provider to process changed source files. Create a repository-scoped review token and copy it immediately.
3. In the repository's **Settings → Secrets and variables → Actions**, create the repository secret `AI_CODE_REVIEWER_TOKEN`. Never commit the token.
4. Download [ai-code-review.yml](client/public/ai-code-review.yml) from the GitHub page and commit it to `.github/workflows/ai-code-review.yml` on the default branch. This repository already contains the same workflow, so its owner only needs to configure the secret.
5. Open, reopen, mark ready, or update a non-draft PR from a branch in the same repository. The Actions run posts a GitHub review and up to 8 inline comments. If an inline anchor is rejected, the summary retains all reported findings.

The workflow runs trusted base-branch code and uses GitHub's built-in short-lived token with only contents-read and pull-requests-write permissions. It **never checks out or executes the PR code**. It skips forks and drafts, deletion-only files, generated/hidden paths, missing or incomplete patches, and oversized files. It reviews up to 3 supported files per run from the first 100 changed files; each file is capped at 12,000 characters and 400 lines. Results are advisory, not an approval or merge block. The service uses one AI attempt per file and limits accounts to 10 automatic file reviews per UTC day with a configurable site-wide budget. An attempted AI call counts even if it fails. The API stores only integration metadata, hashed credentials and usage counters, not the submitted code or review results. Source is sent to the configured AI provider and findings are posted in GitHub. Replacing/revoking the token disables subsequent requests with the old token. The token is scoped to a repository name, not a GitHub OAuth installation; a maintainer must install the workflow and secret separately.

Run the workflow tests with `python3 tests/pr_workflow_test.py`. They simulate GitHub and review API responses, including inline anchors, fallback summaries and stale PR guards.

### VS Code extension

The official project extension lets developers review an active source file or selected block without leaving VS Code. Download the manually installable VSIX from the [live VS Code page](https://ai-code-reviewer-beta-five.vercel.app/vscode).

- Sign in with the existing AI Code Reviewer account; the session is stored in VS Code SecretStorage.
- Use **AI Code Reviewer: Review Selection** or **AI Code Reviewer: Review Current File** from the Command Palette or the editor context menu.
- Findings are linked to the original editor positions in Problems and the AI Code Reviewer Output panel, with hybrid/static provenance where supported.
- View available suggested code in a separate read-only editor. No source files are changed or executed.
- Reviews require explicit upload consent and are saved in account History. JavaScript/JSX, TypeScript/TSX and Python receive hybrid analysis; Java, C/C++ and Go use AI only. The client caps each submission at 80,000 characters and 2,500 lines.

Install by choosing **Extensions → … → Install from VSIX…**. Requires VS Code 1.96 or later. The extension is not published on the Marketplace. The source is in [extension/](extension/); run `npm test` there to run mocked editor-host and API tests, and `npm run package` to build the distributable with VSCE. CI checks that the released VSIX matches its source.

### Developer Improvement Analytics and Review History

The private dashboard aggregates saved website and VS Code reviews without making additional AI requests.

- Filter by UTC date range, programming language and scoring method (hybrid, AI-only or earlier scoring).
- Review counts, mean and best scores, findings per review, severity and finding provenance, and average quality-category scores.
- Observe daily, weekly or monthly score trends; only periods containing scored reviews are shown.
- Identify recurring issue categories by the number of **distinct reviews** affected. Repeated flags in one review do not inflate recurrence. Specific recurring static rules are derived from known static rule IDs, not free-form AI titles.
- Get targeted learning priorities from stored finding categories or verified static-rule IDs, with the supporting review and finding counts.
- Compare recent and previous scores separately by language and scoring method, using non-overlapping windows of three to five scored reviews each. Scores are review observations, not a direct measure of developer skill.
- Access, generate missing suggestions for and delete saved reviews in History.

Analytics are computed from metadata for the latest 1,000 matching saved reviews, with an explicit warning if older records are excluded. The authenticated endpoint selects only scores, dates, languages and structured issue metadata; it does not return source code or raw model explanations. Guest and automated pull request results are not persisted in History and are therefore excluded. Existing review records and scoring are not modified.

### Performance and scalability

- Page-level lazy imports load the editor, analytics, History, GitHub and other modules only when their routes are visited. Monaco and report PDF generation remain lazy.
- History requests 12 metadata records per page; saved-review comparison requests 30. Search, language/finding filters and sorting apply to the full authenticated account, not just loaded pages. Both can load additional pages, and deep-linked comparison selections can be looked up independently. The new history endpoint caps page size at 50 and excludes source, suggested code, full issue explanations and score breakdowns. Full reports are fetched only when opened.
- The legacy list endpoint remains available for old API clients. Page offsets can shift if saved records change concurrently; the web UI deduplicates loaded IDs and starts over after filter changes or deletion. A reload refreshes the list.
- Suggested-code retries reuse the original static scan within that request; candidate validation still runs independently. No cross-account or persistent source-code cache is introduced, and AI request budgets are unchanged.
- Production-build measurements (same source baseline and Vite build options): initial landing JS + CSS gzip estimate falls from 132.93 kB to about 85.14 kB (36% smaller), counting the entry, landing route and all static chunk dependencies. This measures asset size, not end-to-end network or AI response latency. Full-provider and production load testing remain separate tasks.


### Hybrid static analysis + AI

- JavaScript and TypeScript: 29 curated ESLint rules (with the TypeScript parser for TS/TSX) detect common correctness, security and code-quality problems. Findings include rule IDs, source locations and deterministic explanations.
- The same AI request receives those findings as evidence, adds context-aware recommendations, and proposes fixes. Results distinguish static-rule and AI findings, with source filters, conservative same-line static/AI matching and exact duplicate AI finding removal.
- Python: seven curated syntax-tree rules (using the Lezer Python parser) check mutable literal/collection-comprehension defaults, bare except clauses, potential direct eval/exec calls, repeated literal dictionary keys, identity comparisons with numeric/string literals, nonempty tuple assertions, and unreachable statements. These checks are deliberately conservative and do not perform semantic or scope analysis.
- C++, Java and Go retain AI-only reviews. Static checking does not execute code, resolve imports, load project configuration or perform full compilation or type checking. Partial parsing, unsupported inputs and analyzer failures are explicitly labelled.
- Static analysis is capped at 80,000 characters, 2,500 lines and 24 reported findings; results indicate truncation. No submitted code or project-supplied configuration is executed.

- AI findings carry a location status. The server matches a short verbatim source fragment against the submitted snippet, corrects uniquely matched line numbers, and removes unreliable line links without hiding the advisory finding. The original fragment is not persisted in the issue. A matched location is not proof of a valid finding; unlocated findings still contribute to the review score.
- Suggested JavaScript, TypeScript and Python code is syntax-checked. When the original static scan is complete and uncapped, candidates must pass the same bounded scan and cannot increase high/critical rule occurrences. This does not establish compilation, correctness, security or semantic equivalence. No snippets are executed.
- Automatic PR reviews prioritize changed-line static findings before applying the report cap and do not process unused code suggestions.

Run the curated known-bug and clean-snippet regression benchmark from the server directory: `npm run benchmark:static`. The 69 curated fixtures check expected rule IDs, including 16 cases with exact finding counts and locations. Its precision and recall are rule-presence metrics on these fixtures, not real-world accuracy or AI quality. The backend test suite checks the same dataset and the combined review integration.

For an opt-in model-quality evaluation, run `npm run benchmark:ai -- --live --limit 4` in the server directory with an AI provider configured. It sends only original synthetic examples (one request per case, no database writes); use `--offset` to select the next batch of the 12 bug/clean examples covering all six languages. It reports expected topic matches, matched source locations and additional findings requiring human assessment. It does not measure real-world AI accuracy. Running without `--live` makes no provider requests.

### Instant guest review

- Try the main editor and receive structured feedback without an account.
- Up to three AI review attempts per network per UTC day (up to 6,000 characters and 180 lines per submission).
- MongoDB-backed atomic guest counters and a configurable, site-wide daily budget; no guest source code or review results are persisted by the application.
- Existing suggested code can be viewed; history, GitHub imports and additional suggested-code generation require an account.

### Authentication

- User registration and login.
- JWT-based authentication.
- Password hashing using bcryptjs (bcrypt algorithm).
- Protected API routes.
- User-specific review history.

---

## Supported Languages

| Language | Support |
|---|---|
| JavaScript | Supported |
| TypeScript | Supported |
| Python | Supported |
| Java | Supported |
| C++ | Supported |
| Go | Supported |

---

## AI Engine

The application features a configurable AI provider architecture
that supports both cloud-based and local AI inference.

| Provider | Default Model | Purpose |
|---|---|---|
| Google Gemini | Gemini 2.5 Flash | Cloud-based AI code analysis |
| Ollama | CodeLlama | Local AI inference and development |

Google Gemini provides cloud-based code analysis suitable for
hosted deployments, while Ollama enables local AI inference
without relying on an external AI API.

The active AI provider can be configured through the
`AI_PROVIDER` environment variable.

```env
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-2.5-flash
```

For local AI inference:

```env
AI_PROVIDER=ollama
OLLAMA_MODEL=codellama
```

The provider abstraction allows the application to switch
between supported AI engines without changing the core
review workflow.

---

## Engineering Highlights

| Engineering Concept | Implementation |
|---|---|
| Full-Stack Development | MERN architecture |
| AI Integration | Configurable Gemini and Ollama providers |
| REST API Design | Express-based API endpoints |
| Authentication | JWT and bcryptjs |
| Input Validation | Shared client and server validation rules |
| Structured AI Output | Parsing and validation of AI responses |
| Weighted Scoring | Server-side code quality evaluation |
| Database Persistence | MongoDB and Mongoose |
| Large Code Handling | Targeted edits instead of complete rewrites |
| Error Handling | Centralised middleware and retry mechanisms |
| API Security | Helmet, CORS and rate limiting |
| Automated Testing | Jest, Supertest and Node test runner |
| Continuous Integration | GitHub Actions |
| Developer Experience | Monaco Editor and GitHub integration |

---

## System Architecture

```mermaid
flowchart TD
    A[Developer] --> B[React Frontend]
    B --> C[Monaco Code Editor]
    B --> D[GitHub Import]
    C --> E[Express REST API]
    D --> E
    E --> F[Authentication and Input Validation]
    F --> G[AI Provider Layer]
    G --> H[Google Gemini]
    G --> I[Ollama]
    H --> J[Response Parsing and Validation]
    I --> J
    J --> K[Weighted Scoring Engine]
    K --> L[MongoDB Database]
    K --> M[Structured Review Results]
    M --> B
    L --> N[Dashboard and Review History]
    N --> B
```

### Review Workflow

1. The developer selects a programming language.
2. Source code is pasted or imported from GitHub.
3. The application validates the submitted input.
4. For JavaScript/TypeScript, ESLint checks source code against a fixed set of rules; Python uses a syntax-tree analyzer. The configured AI provider analyses the source code and receives the static findings as context.
5. The backend parses and validates the AI response.
6. The scoring engine calculates the overall quality score.
7. Issues and complexity estimates are displayed.
8. Improved code is generated when applicable.
9. For signed-in users, the review is stored in MongoDB. Guest results are transient.
10. Signed-in developers can revisit their saved reviews from History.

Submitted source code is analysed but never executed by the
application.

For files exceeding 6,000 characters or 180 lines, the initial review
requests targeted edits instead of a complete rewrite. A fallback
may request code-only output for submissions up to 12,000 characters,
or use line-based edits for larger submissions.

---

## Code Scoring System

The application evaluates source code using a weighted
five-category scoring model.

| Category | Weight |
|---|---:|
| Correctness | 30% |
| Security | 25% |
| Performance | 15% |
| Maintainability | 15% |
| Code Quality | 15% |
| **Total** | **100%** |

The overall score is calculated on the server. Hybrid reviews score the merged static and AI findings by severity without applying overlapping heuristic source-code penalties. AI-only or skipped/unavailable static reviews retain the previous scoring approach. Stored historical scores are not recalculated. Given the same inputs and findings, scoring is deterministic; AI findings may vary between reviews.

The scoring mechanism provides a structured evaluation
rather than relying entirely on an arbitrary AI-generated
numerical rating.

---

## Technology Stack

### Frontend

- React 19
- Vite
- React Router
- Monaco Editor
- JavaScript

### Backend

- Node.js 22.13+ (or supported newer LTS)
- Express.js 5
- REST APIs

### Database

- MongoDB
- Mongoose 9

### Artificial Intelligence

- Google Gemini API
- Ollama
- CodeLlama
- Structured AI response processing

### Authentication and Security

- JSON Web Tokens (JWT)
- bcryptjs
- Helmet
- CORS
- API rate limiting

### Testing and Developer Tools

- Jest
- Supertest
- Node test runner
- Postman
- Oxlint
- GitHub Actions
- Git and GitHub

### Hosting Stack

- Vercel
- MongoDB Atlas

---

<!--
## Explore the live application

- [Code editor and guest review](https://ai-code-reviewer-beta-five.vercel.app/review) — choose a language, load a sample, and press Ctrl/Command + Enter to review.
- [Developer dashboard](https://ai-code-reviewer-beta-five.vercel.app/dashboard) and [History](https://ai-code-reviewer-beta-five.vercel.app/history) — sign in to view your saved results and analytics.
- [GitHub integration](https://ai-code-reviewer-beta-five.vercel.app/github) and [VS Code extension](https://ai-code-reviewer-beta-five.vercel.app/vscode) — explore the developer tooling.

The live demo shows the current interface; account-only pages require sign-in.

---

## Getting Started

### Prerequisites

Make sure the following are installed or configured:

- [Node.js 22](https://nodejs.org/)
- [Git](https://git-scm.com/)
- [MongoDB](https://www.mongodb.com/)
- [Google Gemini API Key](https://aistudio.google.com/apikey)
  or [Ollama](https://ollama.com/)

### 1. Clone the Repository

```bash
git clone https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER.git

cd AI-CODE-REVIEWER
```

### 2. Backend Setup

```bash
cd server
npm install
```

Create a `.env` file inside the `server` directory using
the root `.env.example` file as a reference.

For macOS/Linux:

```bash
cp ../.env.example .env
```

For Windows Command Prompt:

```cmd
copy ..\.env.example .env
```

Configure the required environment variables and start
the backend:

```bash
npm run dev
```

Backend URL:

```text
http://localhost:5000
```

### 3. Frontend Setup

Open a second terminal from the project root.

```bash
cd client
npm install
```

For macOS/Linux:

```bash
cp .env.example .env
```

For Windows Command Prompt:

```cmd
copy .env.example .env
```

Start the frontend:

```bash
npm run dev
```

Frontend URL:

```text
http://localhost:5173
```

### 4. Optional Ollama Setup

If using Ollama instead of Gemini, install Ollama and
download the configured model:

```bash
ollama pull codellama
```

Ensure that the Ollama service is running before
submitting a review.

---

## Environment Variables

### Backend Configuration

Create `server/.env`:

```env
PORT=5000
NODE_ENV=development

CORS_ORIGIN=http://localhost:5173

MONGODB_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_jwt_secret
JWT_EXPIRES_IN=7d

AI_PROVIDER=gemini

GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash

OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=codellama
```

| Variable | Description | Default |
|---|---|---|
| `PORT` | Backend API port | `5000` |
| `NODE_ENV` | Application environment | `development` |
| `CORS_ORIGIN` | Allowed frontend origin (production) | `http://localhost:5173` |
| `CORS_PREVIEW_ORIGINS` | Optional comma-separated exact trusted preview origins | Empty |
| `MONGODB_URI` | MongoDB connection string | Required |
| `JWT_SECRET` | Long, random JWT signing secret | Required |
| `JWT_EXPIRES_IN` | Authentication token lifetime | `7d` |
| `GUEST_DAILY_BUDGET` | Maximum guest AI attempts across the site per UTC day (0 disables guest review) | `30` |
| `PR_REVIEW_DAILY_BUDGET` | Site-wide maximum automatic PR file review attempts per UTC day (0 disables automation) | `30` |
| `AI_PROVIDER` | Active AI provider | `ollama` |
| `GEMINI_API_KEY` | Gemini authentication key | Required for Gemini |
| `GEMINI_MODEL` | Gemini model | `gemini-2.5-flash` |
| `OLLAMA_BASE_URL` | Ollama service URL | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Local AI model | `codellama` |

The example above explicitly selects Gemini. If no provider
is specified, the documented application default is Ollama.

### Frontend Configuration

Create `client/.env`:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Backend REST API base URL |

Never commit actual API keys, database credentials or
JWT secrets to version control. The committed `.env.example` files
contain only sample settings; use private `.env` files locally.
See [frontend setup](client/README.md) for client-specific details.

---

## API Reference

Protected endpoints require a valid JWT in the
Authorization header.

```http
Authorization: Bearer <token>
```

### Authentication Endpoints

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| POST | `/api/auth/register` | Register a new user | No |
| POST | `/api/auth/login` | Authenticate a user | No |
| GET | `/api/auth/me` | Get current user | Yes |

### Review Endpoints

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/github/automation` | Read integration status and allowance | Yes |
| POST | `/api/github/automation` | Create/replace repository-scoped review token | Yes |
| DELETE | `/api/github/automation` | Revoke review token | Yes |
| POST | `/api/github/pull-review` | Review a changed source file (scoped review token required) | Review token |
| GET | `/api/guest-reviews/allowance` | Read guest allowance for the current network | No |
| POST | `/api/guest-reviews` | Create a transient guest review | No |
| POST | `/api/reviews` | Create and save an AI review | Yes |
| GET | `/api/reviews` | Legacy unpaginated review history (compatibility) | Yes |
| GET | `/api/reviews/history` | Paginated, private review metadata; `page`, `limit` (1–50), `query`, `language`, `severity`, `sort`, optional `include` review ID | Yes |
| GET | `/api/reviews/analytics` | Private aggregated developer analytics; optional `range` (7, 30, 90, all), `language`, `mode` filters | Yes |
| GET | `/api/reviews/:id` | Retrieve a specific review | Yes |
| POST | `/api/reviews/:id/suggested-code` | Generate suggested code | Yes |
| DELETE | `/api/reviews/:id` | Delete a review | Yes |

### GitHub Integration

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/github/repository?url=` | Fetch public repository files | Yes |

### System Endpoint

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| GET | `/api/health` | API process health check (not a database readiness check) | No |
| GET | `/api/ready` | Bounded MongoDB connectivity check (200 ready, 503 unavailable); short per-instance cache | No |

### Example Review Request

```http
POST /api/reviews
Content-Type: application/json
Authorization: Bearer <token>
```

```json
{
  "language": "javascript",
  "sourceCode": "function add(a, b) { return a - b; }"
}
```

The review identifies issues in the submitted code and
provides structured feedback, a quality score, complexity
estimates and suggested improvements when available.

### API Limits

| Resource | Limit |
|---|---|
| General API requests | 300 per 15 minutes |
| Review creation and suggested-code endpoint requests (shared limit) | 20 per 15 minutes |
| JSON request body | 1 MiB |
| Guest AI attempts per network | 3 per UTC day |
| Guest AI attempts across all networks | 30 per UTC day by default (configurable) |
| Guest source code | 6,000 characters and 180 lines |

These limits apply to incoming API requests; one review request can
make more than one model call when a retry or recovery is needed.
Guest submissions use at most one model call; valid attempts count even if
the model fails. Invalid or oversized input does not consume the allowance.
Guest quotas reset at 00:00 UTC; networks sharing a public address share
the allowance. Rotating IP addresses can evade the per-network limit but
cannot exceed the global guest budget.

### Manual API Testing

Import the [Postman collection](server/postman/AI-Code-Review-System.postman_collection.json),
set `baseUrl` and local test-account credentials, then register or log in.
The collection stores the returned bearer token and review ID for later requests.
Run destructive requests only against a disposable test review.

---

## Testing and CI/CD

The application includes automated testing and continuous
integration to improve reliability and maintainability.

### Backend Tests

```bash
cd server
npm test
```

### Frontend Tests

From the project root:

```bash
cd client
npm test
```

### Linting

```bash
npm run lint
```

### Production Build

```bash
npm run build
```

### Continuous Integration

GitHub Actions runs the configured checks on pushes and
pull requests targeting the `main` or `master` branch.

The CI pipeline includes:

- Backend automated tests.
- Frontend linting.
- Frontend production build verification.

---

## Project Structure

```text
AI-CODE-REVIEWER/
│
├── .github/
│   └── workflows/          # Continuous integration
│
├── client/                 # React frontend
│   ├── src/
│   │   ├── components/     # Reusable UI and editor components
│   │   ├── context/        # Authentication state
│   │   ├── pages/          # Application pages
│   │   ├── services/       # API communication
│   │   └── utils/          # Client-side utilities
│   └── tests/              # Frontend tests
│
├── server/                 # Express backend
│   ├── postman/            # API testing collection
│   ├── review-input/       # Shared input validation rules
│   ├── src/
│   │   ├── config/         # Database and environment configuration
│   │   ├── controllers/    # Request handlers
│   │   ├── middleware/     # Authentication and validation
│   │   ├── models/         # MongoDB schemas
│   │   ├── routes/         # REST API endpoints
│   │   ├── services/       # AI providers and review logic
│   │   └── utils/          # Scoring, parsing and token utilities
│   └── tests/              # Backend tests
│
├── .env.example            # Environment variable template
└── README.md               # Project documentation
```

---

## Security

Security measures implemented in the application include:

- JWT-based authentication.
- Password hashing using bcrypt.
- Protected API endpoints.
- User-specific review access.
- Helmet security headers.
- Cross-Origin Resource Sharing configuration.
- API rate limiting.
- Request body size restrictions.
- Server-side input validation.
- Structured AI response validation.
- Syntax validation for suggested JavaScript and TypeScript.
- Environment-based credential management.

Submitted source code is never executed by the application.

Signed-in source code and review results are stored in MongoDB.
Guest reviews are returned directly to the browser and are not stored by
the application. MongoDB stores only a date-scoped HMAC of the network
identifier, a count, expiry timestamp and global daily counters. Expired
counters are cleaned up by a MongoDB TTL index. Guest requests fail closed
if quota storage or network identity is unavailable.
On Vercel the service relies on the platform-provided
`x-vercel-forwarded-for` header when `VERCEL=1`; conventional Node hosting
uses the socket IP and ignores forwarded headers. For another reverse
proxy, configure a verified trusted network identity before enabling guests.
When using Gemini, submitted source code (including guest code) is sent to the cloud AI
provider for analysis. Avoid submitting confidential code, credentials
or secrets without appropriate authorisation.

---


### Production request protection

- Login and registration are bounded by 15 and 5 attempts respectively per network in a fixed 15-minute window. Sign-in also limits each normalized email/network pair to 10 attempts. Signed-in review and new suggestion generation share a 20-operation window per account **and** per network across server instances; viewing an existing suggestion does not consume a generation reservation. Repository imports are limited to 15 per account and 30 per network per window. Shared MongoDB counters use atomic increments and keyed hashes rather than storing raw identities. Failed reservations return a 503 without starting costly work. Guest and automatic PR daily quotas remain unchanged.
- The optional `ACCOUNT_REVIEW_DAILY_BUDGET` environment variable is a site-wide UTC daily circuit breaker for signed-in review operations. Leave it unset to use only the normal per-account/network protection. Each permitted operation may use up to two AI calls; this is not a token or monetary limit.
- Account JWTs must be signed with HS256, expire, and carry a valid account ID. Normally issued JWTs remain compatible. New passwords require 15 characters and must fit bcrypt's 72-byte input limit; existing shorter passwords remain accepted at sign-in. Login failures use a uniform message and run bcrypt even for unknown emails.
- API responses are non-cacheable, internal errors are sanitized, and the frontend enforces a content security policy allowing scripts and workers from its own origin, the configured production API, required font hosts, and the local print-preview frame. Framing by other sites, object embeds, unrelated network destinations and unnecessary browser permissions are restricted. If hosting a different frontend/API pair, update `client/vercel.json`'s `connect-src` alongside the API environment variable. Only explicitly configured CORS origins are allowed.
- Repository imports accept a public GitHub root (URL or owner/repository), encode paths, skip hidden/generated or oversized files, disallow redirects, enforce a shared 15-second deadline and bound upstream response sizes. Import up to 12 supported source files without executing them.

These controls are defense in depth, not a penetration-test certification. The general API limiter is still per-instance, fixed windows can allow bursts at boundaries, JWTs remain bearer credentials, and registration still reports duplicate accounts. MFA, verified email/reset flow, distributed network attack protection, dependency scanning and production load/security testing remain separate tasks.

## Deployment

The frontend and backend can be deployed as separate services.

### Backend Deployment

Deploy the backend from the `server/` directory.

Configure the required environment variables, including:

```env
NODE_ENV=production
CORS_ORIGIN=https://your-frontend-url
AI_PROVIDER=gemini
MONGODB_URI=your_mongodb_atlas_uri
JWT_SECRET=your_secure_jwt_secret
GEMINI_API_KEY=your_gemini_api_key
```

For a conventional Node.js host, use:

```bash
npm start
```

Serverless hosting requires the appropriate entry point and routing
configuration for that platform; the backend start command above is
for a conventional Node.js service.

### Frontend Deployment

Configure the production API URL:

```env
VITE_API_BASE_URL=https://your-backend-url/api
```

Build the frontend:

```bash
npm run build
```

The frontend depends on shared validation rules located
inside `server/review-input`. Therefore, the deployment
build requires access to the complete repository.

Configure the hosting platform to support client-side
routing by serving `index.html` for application routes. The committed Vercel
rewrites cover login, registration, dashboard, GitHub and history. The API
allows the live frontend and exact trusted preview origins, not arbitrary
Vercel websites. A preview using the production API will only have new
endpoints after the backend production deployment.

For cloud deployments, Gemini is recommended unless the
backend has access to a running Ollama instance.

Guest review uses the existing MongoDB database and requires no additional
service. Confirm the database user can create the guest quota collection
and TTL index, and the Vercel system environment variable `VERCEL=1` is
available. Choose `GUEST_DAILY_BUDGET` according to the actual provider
quota and budget; set it to 0 to disable the feature. After deployment,
verify the guest allowance endpoint, one guest review, and existing account
login/history. Do not exhaust real production quotas just to test limits.

---

### Production monitoring

- **API signals:** structured `api_request` logs hold a random server-generated request ID, fixed route label, method, HTTP status, elapsed milliseconds and completion/abort outcome. Look for `X-Request-Id` in API response headers to correlate a specific request. Successful liveness polls are not logged by the application.
- **Errors:** `api_error` records fixed categories for server errors handled by the API; request logs also capture failures returned directly by handlers.
- **AI provider usage:** `ai_provider` records each provider invocation, including retries, network-attempt status, HTTP status, outcome, latency and reported token counts when available. Unknown counts are null, not estimates; this is not a billing ledger. Model success does not necessarily mean the review passed validation.
- **Availability:** [Production availability](https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER/actions/workflows/availability.yml) checks the public frontend, API liveness and MongoDB readiness hourly (and on manual dispatch). Failed probes retry once; persistent failures fail the workflow. GitHub scheduling is best effort and notifications depend on account settings. It does not invoke the AI provider or use review allowances.
- **Privacy:** application monitoring does not record source code, prompts, responses, account identifiers, IP addresses, raw URLs, secrets or raw errors. No additional monitoring vendor, database collection or keys are required.

Open the backend project in Vercel and select **Logs**; search for `api_request`, `api_error`, `ai_provider` or the request ID. Log retention and platform alerts depend on your hosting plan and configuration. The readiness endpoint verifies database connectivity, not upstream AI availability, and can briefly return a cached result.

## Known Limitations

- AI-generated findings may be inaccurate or incomplete.
- Complexity estimates should be independently verified.
- Suggested code should be reviewed and tested before use.
- GitHub integration currently supports public repositories.
- GitHub imports are subject to unauthenticated API rate limits and
  are limited to the first 12 eligible source files on the default branch
  (up to 70,000 bytes per file).
- Large source files may receive targeted edits instead of
  complete code rewrites.
- AI provider availability, quotas and response times may
  affect review generation.
- The application does not execute submitted source code.

---

## Future Enhancements

Potential improvements planned for future development:

- Additional programming language support.
- Multi-file and repository-level code analysis.
- GitHub pull request review integration.
- Advanced static analysis integration.
- Customisable code quality rules.
- Historical code quality trends.
- Expanded automated testing recommendations.
- Broader IDE integrations and VS Code Marketplace publication.

These features represent potential future improvements
and are not necessarily implemented in the current version.

---

## Author

<div align="center">

### Aditya Kumar

[Portfolio](https://aditya-portfolio-six-silk.vercel.app/)

Copyright © 2026 Aditya Kumar for original contributions to AI Code Reviewer. See [COPYRIGHT.md](COPYRIGHT.md) for attribution and third-party notices. Existing license terms are unchanged.

**MERN Stack Developer | Aspiring Software Development Engineer**

Passionate about full-stack development, artificial intelligence,
problem-solving and building scalable software applications.

[![GitHub](https://img.shields.io/badge/GitHub-aadityakumar--netizen-181717?style=for-the-badge&logo=github)](https://github.com/aadityakumar-netizen)

</div>

---

<div align="center">

### Built with MERN Stack & Artificial Intelligence

**Analyse smarter. Code better. Build confidently.**

If you find this project useful, consider giving the
repository a star.

</div>

### Compare review versions and get started

New visitors see the product introduction at `/` (also available at `/home`); signed-in visitors open the editor at `/review`. The direct editor remains available to everyone and the sample button loads code without submitting an AI request.

After a review, select **Review revised code**, edit the same snippet and submit a new review to compare the reports. Applying selected suggested changes also establishes a comparison baseline. This comparison is kept in the current editor session; signed-in users can independently select two saved versions under **History → Compare reviews**. Only compare versions of the same file/snippet. Findings are matched conservatively by recorded identity and, for repeated findings, unique source lines. “No longer reported” is not proof of a fix. Score differences require compatible recorded scoring methods and analysis coverage.

## Privacy and responsible disclosure

[Privacy & data information](https://ai-code-reviewer-beta-five.vercel.app/privacy.html) · [Security reporting](SECURITY.md)
