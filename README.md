# Blustream Signal Harvester

A web-based tool that harvests consumer signals from multiple platforms (Google, Reddit, YouTube, Quora, Twitter/X, Instagram, Amazon, Flipkart) using DataForSEO SERP APIs and processes them with Gemini AI for the MCI (Men's Care India) Dev App.

## Architecture

- **Frontend**: React 19 + TypeScript + Vite
- **AI Processing**: Google Gemini (signal normalization & trust scoring)
- **Data Sources**: DataForSEO SERP API (Google, Reddit, YouTube, Quora, Twitter, Instagram, Amazon, Flipkart)
- **Storage**: Firebase Firestore (persists harvested signals for MCI Dev App consumption)

## How It Works

1. **Query Planning** — Generates search queries from configured men's care categories
2. **Signal Harvesting** — Fetches SERP results from multiple providers via DataForSEO
3. **AI Normalization** — Gemini processes raw results into structured consumer signals
4. **Trust Scoring** — Each signal gets a trust/quality score
5. **Persistence** — Signals are stored in Firestore, feeding the MCI Dev App

## Local Development

**Prerequisites:** Node.js 18+

```bash
npm install
```

Set your Gemini API key in `.env.local`:
```
GEMINI_API_KEY=your_key_here
```

Run the dev server:
```bash
npm run dev
```

App runs at `http://localhost:3000`

## Deploying to Vercel

1. Push this repo to GitHub
2. Import the repo in [Vercel](https://vercel.com)
3. Set the environment variable `GEMINI_API_KEY` in Vercel project settings
4. Deploy — Vercel auto-detects Vite

**Note:** DataForSEO credentials and Gemini API key are entered via the UI at runtime, so the only env var needed at build time is `GEMINI_API_KEY` (used as a fallback).

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `GEMINI_API_KEY` | Yes | Google Gemini API key (fallback if not entered in UI) |

## License

Private — Blustream
