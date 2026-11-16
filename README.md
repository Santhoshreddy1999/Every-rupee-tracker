# Every Rupee

A phone-first ledger for a monthly salary and every rupee that leaves through PhonePe, Google Pay, CRED, or Amazon Pay.

Log the salary when it lands. Log each UPI payment with the app, the category, and who you paid. The month then shows what is left, a safe amount per day, which app took the most, and whether the current pace finishes over or under the salary.

Add it to your home screen and the same ledger opens on iPhone and Android.

## Use it

1. Log this month's salary (credit, usually from the bank).
2. Each time you pay, log the amount, the UPI app, and who you paid. Paise are kept, so ₹486.50 stays ₹486.50.
3. Switch months with the arrows. Home is the dashboard, Activity is the full list, and an entry can be edited or deleted.

The first time you open a local copy, November (or the current month) is filled with an example so the dashboard is visible. It is labelled **Example month**. Saving your own entry replaces it, or clear it from the banner. An empty month can load that example again.

## Run locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:4721

Local data lives in memory and resets when the dev server stops. If `DATABASE_URL` is already set for another database, start the app with it unset so this project does not write there:

```bash
env -u DATABASE_URL npm run dev
```

```bash
npm test
npm run lint
npm run build
```

Months are counted in India time (Asia/Kolkata).
