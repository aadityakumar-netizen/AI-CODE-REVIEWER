<div align="center">
AI Code Reviewer
Write better code. Identify issues. Understand complexity.
A full-stack AI-powered code review platform that transforms source code into structured, actionable engineering feedback.
![Node.js](https://img.shields.io/badge/Node.js-22-339933?style=flat-square&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?style=flat-square&logo=mongodb&logoColor=white)
![Monaco](https://img.shields.io/badge/Editor-Monaco-007ACC?style=flat-square)
![Gemini](https://img.shields.io/badge/AI-Gemini-4285F4?style=flat-square&logo=googlegemini&logoColor=white)
![Ollama](https://img.shields.io/badge/AI-Ollama-000000?style=flat-square)
Features · Architecture · Getting Started · API Reference
<!-- Add a verified live demo link here. -->
</div>
Overview
AI Code Reviewer helps developers identify bugs, security vulnerabilities, performance bottlenecks and maintainability issues before code reaches production. Paste a snippet or import a source file from a public GitHub repository to receive a structured review, a weighted quality score, complexity estimates and suggested improvements.
Unlike a simple AI chat interface, the application combines AI-generated findings with server-side validation, deterministic scoring logic, authenticated review history and an integrated code editor.
Screenshots
<!-- Add actual application screenshots to docs/images/ and uncomment the following lines.
![Code review workspace](docs/images/review.png)
![Review results](docs/images/results.png)
![Analytics dashboard](docs/images/dashboard.png)
![GitHub repository import](docs/images/github.png)
Features
Feature	Description
Structured AI reviews	Categorised bugs, security, performance and style findings with severity, explanations and fixes.
Weighted quality scoring	Overall score out of 100 with five category scores.
Complexity analysis	Estimated time and space complexity for original and suggested code.
Suggested code	Side-by-side comparison, one-click copy and on-demand generation for missing suggestions, including saved reviews.
Monaco Editor	Syntax highlighting, issue markers, jump-to-line navigation and word wrapping.
Input validation	Rejects non-code and unsupported languages, warns about language mismatches and detects duplicate paste attempts.
Large-code handling	Uses targeted edits rather than full rewrites for larger submissions.
GitHub integration	Browse up to 12 source files from a public repository and review selected files.
Review history	Retrieve and delete saved reviews and revisit previous findings.
Analytics dashboard	Track average scores, best scores and recurring issue categories.
Flexible AI providers	Supports local Ollama models and Google Gemini.
Retry handling	Automatically retries once when needed during suggested-code generation.
Supported languages: JavaScript, TypeScript, Python, Java, C++ and Go.
Engineering Highlights
Structured response validation: AI output is parsed and validated before it is used by the application.
Deterministic scoring: Server-side scoring uses issue severity and source-code checks rather than relying solely on an AI-generated score.
Scalable review strategy: Submissions exceeding 6,000 characters or 180 lines receive targeted edits instead of a complete rewrite.
Syntax validation: Suggested JavaScript and TypeScript code is parsed for syntax errors. User-submitted code is never executed.
Security controls: JWT authentication, bcrypt password hashing, Helmet, CORS and request rate limiting.
Provider abstraction: Switch between local and hosted AI providers through environment configuration.
Architecture
```mermaid
flowchart TD
    U[Developer] --> C[React + Monaco Editor]
    C -->|REST API| A[Express API]
    A --> V[Authentication and input validation]
    V --> R[Review service]
    R --> P{AI provider}
    P --> O[Ollama]
    P --> G[Google Gemini]
    O --> S[Response validation and scoring]
    G --> S
    S --> D[(MongoDB)]
    S -->|Structured review| C
    D -->|Review history| A
```
Review Pipeline
Validate the submitted code and selected language.
Request structured findings from the configured AI provider.
Parse and validate the response.
Calculate category scores and the overall quality score.
Validate suggested JavaScript or TypeScript syntax when applicable.
Persist the review and return the results to the client.
Scoring Model
Category	Weight
Correctness	30%
Security	25%
Performance	15%
Maintainability	15%
Code Quality	15%
Total	100%
Scores and complexity estimates are decision-support indicators, not guarantees of correctness.
Tech Stack
Layer	Technology
Frontend	React 19, Vite, React Router, Monaco Editor
Backend	Node.js 22, Express 5
Database	MongoDB, Mongoose 9
Artificial intelligence	Ollama (default), Google Gemini
Authentication	JWT, bcrypt
Security	Helmet, CORS, rate limiting
Testing	Jest, Supertest, Node test runner
Developer tooling	GitHub Actions, Oxlint, Postman
Getting Started
Prerequisites
Node.js 22
MongoDB — local or Atlas
Ollama or a Google Gemini API key
1. Clone the repository
```bash
git clone https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER.git
cd AI-CODE-REVIEWER
```
2. Configure and start the backend
```bash
cd server
npm install
cp ../.env.example .env
```
On Windows Command Prompt, use `copy ..\.env.example .env` instead of `cp`.
Edit `server/.env` with your MongoDB URI, JWT secret and AI provider configuration. If using Ollama, start Ollama and download the configured model:
```bash
ollama pull codellama
```
Start the backend:
```bash
npm run dev
```
API: `http://localhost:5000`
3. Configure and start the frontend
In a second terminal, from the repository root:
```bash
cd client
npm install
cp .env.example .env
npm run dev
```
On Windows Command Prompt, use `copy .env.example .env` instead of `cp`.
Open `http://localhost:5173` in your browser.
Environment Variables
Backend (`server/.env`)
Variable	Description	Default
`PORT`	API port	`5000`
`NODE_ENV`	Environment mode	`development`
`CORS_ORIGIN`	Allowed frontend origin	`http://localhost:5173`
`MONGODB_URI`	MongoDB connection string	Required
`JWT_SECRET`	Token signing secret	Required
`JWT_EXPIRES_IN`	Token lifetime	`7d`
`AI_PROVIDER`	`ollama` or `gemini`	`ollama`
`OLLAMA_BASE_URL`	Ollama server address	`http://127.0.0.1:11434`
`OLLAMA_MODEL`	Ollama model	`codellama`
`GEMINI_API_KEY`	Required for Gemini	None
`GEMINI_MODEL`	Gemini model	`gemini-2.5-flash`
Frontend (`client/.env`)
Variable	Description	Default
`VITE_API_BASE_URL`	Backend API base URL	`http://localhost:5000/api`
Never commit real credentials or expose server-side secrets through frontend environment variables.
API Reference
Protected endpoints require `Authorization: Bearer <token>`.
Method	Endpoint	Description	Auth
GET	`/api/health`	Health check	No
POST	`/api/auth/register`	Create an account	No
POST	`/api/auth/login`	Authenticate and receive a token	No
GET	`/api/auth/me`	Get current user	Yes
POST	`/api/reviews`	Create a review	Yes
GET	`/api/reviews`	List user reviews	Yes
GET	`/api/reviews/:id`	Retrieve a review	Yes
POST	`/api/reviews/:id/suggested-code`	Generate suggested code	Yes
DELETE	`/api/reviews/:id`	Delete a review	Yes
GET	`/api/github/repository?url=`	Import public repository files	Yes
Example Request
`POST /api/reviews`
```json
{
  "language": "javascript",
  "sourceCode": "function add(a, b) { return a - b; }"
}
```
API Limits
Overall: 300 requests per 15 minutes.
AI requests: 20 per 15 minutes.
Request body: 1 MB maximum.
Testing
```bash
# Backend (from repository root)
cd server
npm test

# Frontend (from repository root)
cd client
npm test
npm run lint
npm run build
```
GitHub Actions runs backend tests, frontend lint and frontend build on pushes and pull requests to `main` or `master`.
Project Structure
```text
AI-CODE-REVIEWER/
├── .github/workflows/       # CI pipeline
├── client/
│   ├── src/
│   │   ├── components/      # Editor, results and layout
│   │   ├── context/         # Authentication state
│   │   ├── pages/           # Review, Dashboard, History, GitHub, Auth
│   │   ├── services/        # API client
│   │   └── utils/           # Client helpers
│   └── tests/
├── server/
│   ├── postman/             # API collection
│   ├── review-input/        # Shared input validation rules
│   ├── src/
│   │   ├── config/          # Environment and database
│   │   ├── controllers/     # Request handlers
│   │   ├── middleware/      # Auth, validation, errors and limits
│   │   ├── models/          # User and Review schemas
│   │   ├── routes/          # REST API routes
│   │   ├── services/        # AI providers and review logic
│   │   └── utils/           # Scoring, parsing and tokens
│   └── tests/
└── .env.example
```
Deployment
Deploy the frontend and backend as separate services.
Service	Configuration
Backend	Deploy `server/` to a compatible Node.js host. For a persistent Node service, use `npm start`. Set `NODE_ENV=production` and configure `CORS_ORIGIN`.
Frontend	Build `client/` with `VITE_API_BASE_URL` pointing to the deployed API, including `/api`. Serve `client/dist`.
Database	Configure a reachable MongoDB instance, such as MongoDB Atlas.
AI provider	Use Gemini for hosted environments unless the backend can reach an Ollama instance.
The frontend build requires access to `server/review-input`, so retain the entire repository in the build environment. Configure SPA fallback routing to serve `index.html` for client-side routes. For serverless hosting, use the host-specific backend entry point and routing configuration.
Security and Known Limitations
Submitted code is not executed by the application.
AI findings and complexity estimates may be inaccurate or incomplete. Independently review and test all suggested changes.
GitHub import supports public repositories only and is subject to GitHub's unauthenticated API rate limits.
Large submissions receive targeted edits; they may not include a complete rewritten file.
Source code is sent to the configured AI provider and reviews are saved in MongoDB. Avoid submitting secrets or confidential code without appropriate authorisation.
Author
Aditya — MERN Stack Developer | Aspiring Software Development Engineer
GitHub Profile
---
<div align="center">
Built to make code reviews more accessible, structured and actionable.
If you find this project useful, consider giving it a star.
</div>
