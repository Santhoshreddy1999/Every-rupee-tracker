# Every Rupee

A phone-first ledger for a monthly salary and every rupee that leaves through PhonePe, Google Pay, CRED, or Amazon Pay.

Log the salary when it lands. Log each UPI payment with the app, the category, and who you paid. The month then shows what is left, a safe amount per day, which app took the most, and whether the current pace finishes over or under the salary.

Add it to your home screen and the same ledger opens on iPhone and Android.

## Use it

1. Log this month's salary (credit, usually from the bank).
2. Each time you pay, log the amount, the UPI app, and who you paid. Paise are kept, so ₹486.50 stays ₹486.50.
3. Switch months with the arrows. Home is the dashboard, Activity is the full list, and an entry can be edited or deleted.

### Import instead of typing

- **Paste messages.** Copy bank SMS or PhonePe, Google Pay, CRED, or Amazon Pay notifications and paste any number of them. Every Rupee reads the amount, debit or credit, the payee, the date, the UPI ref, and the app, then guesses a category. You review the list, fix anything, and add the ones you want.
- **Bank statement CSV.** Upload the CSV from net banking. Date, Narration or Description, and Debit and Credit (or Amount with a type) columns are found automatically, and HDFC, ICICI, and SBI style UPI and NEFT narrations become clean merchant names.
- **Share from Android.** Install the app from Chrome, then share any SMS to Every Rupee. It opens on the import screen with that message already read.
- Anything already logged (same UPI ref, or same day, amount, and type) is flagged and unticked. Once you file a payee under a category, later imports from that payee use it too.

### Plan

- **Saving goal.** Set how much you want to keep each month. The daily figure is what you can spend after the goal and the bills still due.
- **Category budgets.** Cap food, shopping, fuel, and others. Bars turn amber at 80% and red past the cap, and the dashboard calls out a budget that has gone over.
- **Repeating payments.** Rent, EMIs, subscriptions, or salary post themselves on their day each month and show under Still due until then. You can also tick **Repeat every month** when logging an entry.
- **Export.** Download this month or every month as CSV for Excel or Google Sheets. The file imports back in.

The dashboard also shows six months of credited against spent, and calls out a category that is running well above the same point last month.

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
npm test        # parser, insights, and ledger tests against an in-memory Postgres
npm run lint
npm run build
```

Months are counted in India time (Asia/Kolkata).
