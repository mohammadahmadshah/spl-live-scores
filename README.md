# SPL Live Scores

Live scores, fixtures and stats for the Super Premier League (SPL), a Cricket 26 online league.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run dev     # local site with the API
                # then open /api/dev/reset once to create the database with sample matches
npm run check   # types, lint, tests and build
```

For the admin pages at `/admin`, copy `.env.example` to `.env` and choose a password.

`src/client` is the website, `src/worker` is the API, `src/shared` holds the cricket rules both use and `migrations` the database. It is built for Cloudflare Workers. Cloudflare builds the test site from `develop`: `npx cf build`, then `npx cf deploy --prebuilt`. New migrations are applied by hand. Putting the site live needs the owner's OK.

Finished work goes into `develop`. The owner merges `develop` into `main`.

See `docs/brief.md` for the scope and `CLAUDE.md` for the working rules.
