# 💌 Long Distance

A small, warm website for long-distance couples. Only the two of you have access.

**Live:** https://lasha15-ant.github.io/long-distance/

![Screenshot](docs/screenshot.png)

## Features
- 🔐 **Log in** with email and password (Supabase Auth)
- 🫶 **Shared space**: one person creates it, the other joins with a 6-character code
- ⏰ **Two clocks**: the time for you and for your partner
- ✈️ **Countdown** until you see each other again
- 💗 **"Thinking of you" button**: your partner gets a live notification
- 💌 **Notes**: short messages, updated live
- 🎴 **This or That** (Questions tab): pick a theme, swipe left or right through 10 questions, and see how many of your answers match your partner's

## Tech
| Part | Used |
|---|---|
| Website | HTML, CSS, JavaScript (no build step) |
| Database + login | [Supabase](https://supabase.com) |
| Hosting | GitHub Pages |
| Security | Row Level Security: each user only sees their own space's data |

```
index.html            the page
style.css             the design
app.js                the logic
config.js             Supabase project URL + public anon key
questions.js          the question themes (easy to add your own!)
quiz.js               the This or That game
supabase/schema.sql   tables, security rules and functions
```

## Setup

### 1. Create the database
1. Open your project on [supabase.com](https://supabase.com).
2. Go to **SQL Editor** → **New query**.
3. Paste the whole content of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. You can safely run it again after updates.

### 2. Fill in `config.js`
- `SUPABASE_URL`: `https://<project-id>.supabase.co`
- `SUPABASE_ANON_KEY`: **Project Settings → API Keys → Legacy API keys → anon public**

> ⚠️ **Never** put the `service_role` / `secret` key in this website.

### 3. Auth redirect URLs
In Supabase under **Authentication → URL Configuration**:
- **Site URL**: `https://lasha15-ant.github.io/long-distance/`
- **Redirect URLs**: add the same URL

### 4. Publish with GitHub Pages
**Settings → Pages** → Source: **Deploy from a branch** → **main** / **(root)** → **Save**.

## Run locally
```bash
python3 -m http.server 8000
```
Then open http://localhost:8000.
