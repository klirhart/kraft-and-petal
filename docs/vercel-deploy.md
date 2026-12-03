# Deploy Kraft & Petal on Vercel

You can host **only the AI API** on Vercel (shop stays on Cloudflare), or host **the whole shop + API** on Vercel. Both use the same project.

I cannot log into your Vercel account from this agent. Do the steps below in the [Vercel dashboard](https://vercel.com/dashboard) (or with the Vercel CLI on your computer after `npx vercel login`).

## Option A — Dashboard (recommended)

### 1. Put the repo where Vercel can read it

Vercel connects to **GitHub**, **GitLab**, or **Bitbucket**.

- If this project is only on Cursor Origin so far, push or mirror it to a GitHub repo you own, then import that repo in Vercel.
- Production branch can be `main` or `cursor/live-chat-support-1e33` while you test.

### 2. Create the Vercel project

1. Open [vercel.com/new](https://vercel.com/new).
2. **Import** your Git repository.
3. Framework preset: **Vite** (or leave auto-detect; `vercel.json` sets it).
4. Build command: `npm run build`
5. Output directory: `dist`
6. Node: **22.x** (Project Settings → General → Node.js Version).
7. Click **Deploy** once (it may fail AI replies until env vars are set — that is fine).

### 3. Add environment variables

Project → **Settings → Environment Variables**. Add for **Production** (and Preview if you want):

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase **service_role** key (secret) |
| `AI_PROVIDER` | `gemini` or `groq` |
| `GEMINI_API_KEY` | From [Google AI Studio](https://aistudio.google.com/apikey) if using Gemini |
| `GROQ_API_KEY` | From [Groq Console](https://console.groq.com/keys) if using Groq |
| `SHOP_ORIGIN` | `https://kraft-and-petal.clairelibrea.workers.dev` (your live shop origin) |
| `VITE_SUPABASE_URL` | Same public Supabase URL (only if the **shop** also runs on Vercel) |
| `VITE_SUPABASE_ANON_KEY` | Public anon key (only if the shop also runs on Vercel) |
| `VITE_AI_REPLY_URL` | Leave **empty** if the shop is on this same Vercel project (same-origin `/api/ai-reply`). If the shop stays on Cloudflare, set this on the **Cloudflare** build instead to your Vercel URL. |

Optional: `AI_FALLBACK_MINUTES`, `GEMINI_MODEL`, `GROQ_MODEL`, `AI_RATE_LIMIT_PER_USER`, `AI_RATE_LIMIT_PER_IP`, `CORS_ALLOWED_ORIGINS` (comma-separated extra origins).

**Redeploy** after saving env vars (Deployments → … → Redeploy).

### 4. Point the Cloudflare shop at Vercel (if shop stays on CF)

In Cloudflare build env (or `.env` for a local rebuild):

```text
VITE_AI_REPLY_URL=https://YOUR-PROJECT.vercel.app
```

No trailing slash. Rebuild and redeploy the Cloudflare site.

### 5. Smoke-test the API

```bash
curl -i -X POST https://YOUR-PROJECT.vercel.app/api/ai-reply \
  -H 'content-type: application/json' \
  -d '{}'
```

Expect **401** (missing auth) or **400** — not 404/500 from a missing function. That means the route is live.

## Option B — CLI from your laptop

```bash
cd kraft-and-petal   # this repo
npx vercel login
npx vercel           # preview
npx vercel --prod    # production
```

When prompted, link the project, then add the same env vars in the dashboard (or `npx vercel env add …`) and redeploy.

## After it is live

1. Copy the production URL (e.g. `https://kraft-and-petal.vercel.app`).
2. Set `VITE_AI_REPLY_URL` on Cloudflare to that origin **or** host the shop on Vercel and leave it empty.
3. In the shop: Admin → Messages → **Away**, then as a purchaser ask about hours — the **AI assistant** label should appear after the fallback delay.

## Free tier

Vercel Hobby is enough for this function. Pair with free Gemini or Groq keys and a free Supabase project.
