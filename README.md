# Vahivat · વહીવટ

A bilingual family income and expense ledger, built web-first in TypeScript with Expo / React Native Web and a Node.js/SQLite backend. No Android or iOS build or publication is included.

## Run the website locally (Windows/macOS/Linux)

Install Node.js 24 LTS, then open a terminal in the project directory. For a fresh Git checkout, build the web files first:

```sh
node server/index.ts
```

Open http://localhost:3000 and select **Create account**. Enter your name, family name and password. The dashboard shows your generated username. Existing members can select **Sign in**.

When you add a family member, choose the relation, optionally change which member they're related to, and give them the generated username and temporary password privately. A phone number is optional for sons, daughters, and grandchildren. Other family members may read each other's transactions, not each other's phone numbers. Only the main member creates accounts or approves deletion. Members record entries under their own name. Everyone in the same family can edit an entry or request its deletion. Editing pauses while the request is pending. The ledger updates when you return to the tab and every 30 seconds while open. From the family tree, the main member can remove a member and end their access. Existing transactions continue to count toward totals. Gujarati is the default language. Entries remain visible and included in totals until approval. EMI is a manual expense category, not an automatic payment schedule.

## Rebuild and check after editing the source

```sh
npm ci
npm run build:web
npm run typecheck
npm test
```

## Before real family use

The local site is not a deployed production service. Host the API and web assets together behind HTTPS, set `NODE_ENV=production` and `VAHIVAT_ORIGIN=https://your-domain`, and use a private persistent volume for `VAHIVAT_DB`. Restrict filesystem access and protect database backups; test restoring them. Use a dedicated restricted process account, upstream request/rate and connection limits, logs that exclude credentials and financial data, and regular dependency updates. Set `HOST` only to the necessary interface. The browser uses an HTTP-only, SameSite cookie (Secure in production); passwords are salted and hashed with scrypt. This release is for a single server, not horizontal scaling. Add account recovery and review security before production use. For native clients later, design native session handling and device testing separately; this edition uses same-origin browser cookies.
