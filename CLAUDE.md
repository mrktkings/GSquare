# Notes for Claude

- This is the G Square Home Decor online store (gsquarehomedecor.com): antique brass lights, sold in the
  United States in US dollars. **Read `store-guide/README.md` first.**
- Stack: React 18 inside Astro, on **AWS Amplify Gen 3** (app `g-square`): hosting, server (`src/pages`,
  `src/server`), Postgres database (`migrations/`) and the admin login. Photos added in the admin are in S3,
  through Amplify's S3 integration.
- `npm run dev` needs no accounts: it starts a small local database with sample prices and orders
  (`scripts/local/`), saves emails as files in `.local/emails` and pretends the payment. `-- --fresh` starts over.
- **Pushing to `main` is production**: Amplify runs new files in `migrations/`, then builds and publishes.
- Amplify installs with a newer, stricter npm than this PC. After changing packages, run
  `npx npm@11.21.3 install --package-lock-only`, then check with `npx npm@11.21.3 ci --dry-run`.
- To check a build the way Amplify serves it: `npm run build`, then `node
  node_modules/@aws-amplifygen3/deployment-manifest/dist/cjs/emulator/hosting-emulator.js --output-dir
  .amplify --port 8085`. The dev server doesn't show routing or caching mistakes.
- **Never add a catch-all page** (`src/pages/[...x]`): on Amplify it swallows every photo and font.
- A new page needs a route in `src/App.jsx` and a line in `src/data/pages.js`.
- Database: a change is a **new file** in `migrations/`. Never edit one that has been deployed.
- Money is whole **US cents** everywhere. Order prices are always set by the database (`place_order`), never
  the browser. A product with no price is "Price on request" and can't be bought.
- A product's options are its glasses (`product_variants`), each with its own photos, stock and, if set, price.
- Customers may log in with an emailed code (`src/pages/api/account.ts`, `src/server/account.ts`), kept apart from
  Amplify's own login, which is only for admins: leave `disableSignUp` on. `/orders/<id>` opens without a login, so
  keep order ids private.
- Shoppers read a saved copy of the products (`/api/catalogue`). Whatever changes a product, price or stock
  must call `refreshShop` (in the admin: `shopChanged`).
- The server must finish its work before it answers (`src/server/confirmed.ts`): Amplify can stop it after.
- Keys live only in Amplify, as secrets (`store-guide/keys.md`). Never put them in code or ask for them in chat.
- Its names: keys `GSQUARE_*`, order code `GSQ`. Never use or change another store's names.
- **Amazon SES is shared** by every MRKT store (`MRKT_SES_ACCESS_KEY_ID`, `MRKT_SES_SECRET_ACCESS_KEY`, IAM
  user `mrkt-ses-api`). Never add a per-store SES key, and leave the IAM user `mrkt-websites-email` alone.
- "See it in your room" is `src/placement/`. The lights' sizes in `src/data/lamp-sizes.json` are estimates
  from photos until the real ones are filled in.
- Copy is short, plain American English. Don't claim anything the shop hasn't confirmed: safety
  certification, warranty, return window, reviews.
