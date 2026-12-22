# AI Code Review System

A full-stack web app that reviews source code with AI. Paste a snippet or open a file from a public GitHub repository to get a score, categorised issues, complexity analysis and a suggested fix.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)

<!-- Add screenshots here, for example:
![Review page](docs/review.png)
![Dashboard](docs/dashboard.png)
-->

## Features

- **Structured AI reviews:** bugs, security, performance and style issues, each with a severity, explanation and suggested fix
- **Weighted scoring:** an overall score out of 100 with a five-part breakdown
- **Complexity analysis:** time and space estimates, compared between the original and suggested code
- **Suggested improved code:** side-by-side comparison and one-click copy
- **Code editor:** Monaco-based, with issue highlighting and jump-to-line
- **Input checks:** rejects non-code and unsupported languages, and warns on a language mismatch
- **GitHub import:** browse up to 12 source files from a public repository and review any of them
- **History and dashboard:** saved reviews, average and best scores, and recurring issue types
- **Pluggable AI provider:** local models through Ollama, or Google Gemini

**Supported languages:** JavaScript, TypeScript, Python, Java, C++ and Go

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, Monaco Editor |
| Backend | Node.js, Express 5 |
| Database | MongoDB, Mongoose |
| AI | Ollama (default), Google Gemini |
| Authentication | JSON Web Tokens, bcrypt |
| Security | Helmet, CORS, rate limiting |
| Testing | Jest, Supertest, Node test runner |
| Tooling | GitHub Actions, Oxlint, Postman |

## How It Works

```text
React client ──> Express API ──> Input validation ──> AI provider (Ollama / Gemini)
                      │                                        │
                      └──────────── MongoDB <── Parse, validate and score
```

1. The server checks that the input is code in a supported language.
2. The AI provider returns structured findings.
3. The server validates the response and calculates the score from issue severity and source-code checks.
4. Suggested JavaScript and TypeScript is parsed for syntax errors. Submitted code is never executed.
5. The review is saved to the user's history.

Files over 6,000 characters or 180 lines receive targeted edits instead of a full rewrite.

### Scoring

| Category | Weight |
|---|---|
| Correctness | 30% |
| Security | 25% |
| Performance | 15% |
| Maintainability | 15% |
| Code Quality | 15% |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 22
- [MongoDB](https://www.mongodb.com/), local or Atlas
- One AI provider: [Ollama](https://ollama.com/) installed locally, or a [Gemini API key](https://aistudio.google.com/apikey)

### Installation

```bash
git clone https://github.com/<your-username>/AI-CODE-REVIEWER.git
cd AI-CODE-REVIEWER
```

**Backend**

```bash
cd server
npm install
cp ../.env.example .env    # then edit the values
npm run dev                # http://localhost:5000
```

**Frontend** (in a second terminal, from the project root)

```bash
cd client
npm install
cp .env.example .env
npm run dev                # http://localhost:5173
```

If you use Ollama, download the model first:

```bash
ollama pull codellama
```

## Environment Variables

### Server (`server/.env`)

| Variable | Description | Default |
|---|---|---|
| `PORT` | API port | `5000` |
| `NODE_ENV` | Environment mode | `development` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB connection string | Required |
| `JWT_SECRET` | Secret used to sign tokens | Required |
| `JWT_EXPIRES_IN` | Token lifetime | `7d` |
| `AI_PROVIDER` | `ollama` or `gemini` | `ollama` |
| `OLLAMA_BASE_URL` | Ollama server address | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Ollama model name | `codellama` |
| `GEMINI_API_KEY` | Required when using Gemini | None |
| `GEMINI_MODEL` | Gemini model name | `gemini-2.5-flash` |

### Client (`client/.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Backend API base URL | `http://localhost:5000/api` |

## API Reference

Protected routes require the header `Authorization: Bearer <token>`.

| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/health` | Health check | No |
| `POST` | `/api/auth/register` | Create an account | No |
| `POST` | `/api/auth/login` | Log in and receive a token | No |
| `GET` | `/api/auth/me` | Current user | Yes |
| `POST` | `/api/reviews` | Create a review | Yes |
| `GET` | `/api/reviews` | List your reviews | Yes |
| `GET` | `/api/reviews/:id` | Get one review | Yes |
| `POST` | `/api/reviews/:id/suggested-code` | Generate suggested code | Yes |
| `DELETE` | `/api/reviews/:id` | Delete a review | Yes |
| `GET` | `/api/github/repository?url=` | Fetch files from a public repository | Yes |

**Example request**

```json
POST /api/reviews
{
  "language": "javascript",
  "sourceCode": "function add(a, b) { return a - b; }"
}
```

**Limits:** 300 requests per 15 minutes overall, 20 AI requests per 15 minutes, and a 1 MB request body.

## Testing

```bash
# Backend
cd server
npm test

# Frontend (from the project root)
cd client
npm test
npm run lint
npm run build
```

On pushes and pull requests to `main` or `master`, GitHub Actions runs the backend tests, frontend lint and frontend build.

## Project Structure

```text
.
├── .github/workflows/     # CI pipeline
├── client/                # React + Vite frontend
│   ├── src/
│   │   ├── components/    # Editor, review results, layout
│   │   ├── context/       # Authentication state
│   │   ├── pages/         # Review, Dashboard, History, GitHub, Login, Register
│   │   ├── services/      # API client
│   │   └── utils/         # Client-side helpers
│   └── tests/
├── server/
│   ├── postman/           # Postman collection
│   ├── review-input/      # Input rules shared by client and server
│   ├── src/
│   │   ├── config/        # Environment and database
│   │   ├── controllers/   # Request handlers
│   │   ├── middleware/    # Auth, validation, errors, rate limits
│   │   ├── models/        # User and Review schemas
│   │   ├── routes/        # API routes
│   │   ├── services/      # AI providers, prompts, review logic
│   │   └── utils/         # Scoring, parsing, tokens
│   └── tests/
└── .env.example
```

## Deployment

Deploy the frontend and backend as two services.

1. **Backend:** deploy `server/` to a Node host. Set the server environment variables, with `NODE_ENV=production` and `CORS_ORIGIN` set to the frontend URL. Use `npm start`.
2. **Frontend:** build `client/` with `VITE_API_BASE_URL` set to the backend URL ending in `/api`, then serve `client/dist` from a static host.

The client depends on `server/review-input`, so the frontend build needs the whole repository, not only the `client/` folder. The static host should also serve `index.html` for all client-side routes.

For hosted deployments, use Gemini unless your server can reach an Ollama instance.

## Known Limitations

- GitHub import works with public repositories only and is subject to GitHub's unauthenticated rate limit.
- AI findings can be wrong or incomplete. Review and test suggested code before using it.

## Author

**Aditya**
