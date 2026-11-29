# 💌 Long Distance

Een kleine, warme website voor koppels op afstand. Alleen jullie twee hebben toegang.

![Screenshot](docs/screenshot.png)

## Functies
- 🔐 **Inloggen** met e-mail en wachtwoord (Supabase Auth)
- 🫶 **Gedeelde ruimte**: één persoon maakt hem aan, de ander sluit aan met een code van 6 tekens
- ⏰ **Twee klokken**: hoe laat het bij jou en bij je partner is
- ✈️ **Aftelklok** tot jullie elkaar weer zien
- 💗 **"Ik denk aan je"-knop**: je partner krijgt live een melding
- 💌 **Briefjes**: korte berichtjes, live bijgewerkt

## Technisch
| Onderdeel | Gebruikt |
|---|---|
| Website | HTML, CSS, JavaScript (geen build-stap nodig) |
| Database + login | [Supabase](https://supabase.com) |
| Hosting | GitHub Pages |
| Beveiliging | Row Level Security: elke gebruiker ziet alleen de data van het eigen koppel |

```
index.html            de pagina
style.css             het design
app.js                de logica
config.js             jouw Supabase-gegevens
supabase/schema.sql   tabellen, beveiligingsregels en functies
```

## Installatie

### 1. Database aanmaken
1. Open je project op [supabase.com](https://supabase.com).
2. Ga naar **SQL Editor** → **New query**.
3. Plak de volledige inhoud van [`supabase/schema.sql`](supabase/schema.sql) en klik op **Run**.

### 2. `config.js` invullen
Ga in Supabase naar **Project Settings → API** en kopieer:
- de **Project URL** naar `SUPABASE_URL`
- de **anon / publishable key** naar `SUPABASE_ANON_KEY`

> ⚠️ Gebruik **nooit** de `service_role` / `secret` key in deze website.

### 3. Login-links instellen
In Supabase onder **Authentication → URL Configuration**:
- **Site URL**: `https://lasha15-ant.github.io/long-distance/`
- **Redirect URLs**: voeg dezelfde URL toe

Zo werkt de bevestigingslink in de registratiemail.

### 4. Online zetten met GitHub Pages
Ga in deze repo naar **Settings → Pages**, kies onder *Source* **Deploy from a branch**, dan **main** en **/ (root)**, en klik op **Save**.
Na ongeveer een minuut staat de site op **https://lasha15-ant.github.io/long-distance/**.

## Lokaal bekijken
```bash
python3 -m http.server 8000
```
Open daarna http://localhost:8000.
