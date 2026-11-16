import assert from "node:assert/strict";
import { test } from "node:test";
import { findDate, parseMessage, parseMessages, parseStatement } from "../src/lib/parse.ts";

const TODAY = "2026-11-16";

test("bank UPI debit SMS keeps paise, merchant, ref and date", () => {
  const row = parseMessage(
    "Rs.486.50 debited from A/c XX1234 on 14-11-26 to VPA swiggy@icici (UPI Ref No 631845220917). Not you? Call 18002586161. Avl Bal Rs 41,230.10",
    TODAY,
  );
  assert.ok(row);
  assert.equal(row.kind, "debit");
  assert.equal(row.amountPaise, 48650);
  assert.equal(row.payee, "Swiggy");
  assert.equal(row.category, "food");
  assert.equal(row.occurredOn, "2026-11-14");
  assert.equal(row.ref, "631845220917");
  assert.equal(row.channel, null);
});

test("HDFC style sent message reads the capitalised payee", () => {
  const row = parseMessage("Sent Rs.120.00 From HDFC Bank A/C x1234 To Namma Metro On 16/11/26 Ref 632011457788 Not You?", TODAY);
  assert.ok(row);
  assert.equal(row.kind, "debit");
  assert.equal(row.payee, "Namma Metro");
  assert.equal(row.category, "transport");
  assert.equal(row.amountPaise, 12000);
});

test("app notification names the UPI app", () => {
  const row = parseMessage("You paid ₹1,899 to Amazon via Amazon Pay UPI on 15 Nov", TODAY);
  assert.ok(row);
  assert.equal(row.channel, "amazonpay");
  assert.equal(row.payee, "Amazon");
  assert.equal(row.category, "shopping");
  assert.equal(row.occurredOn, "2026-11-15");
});

test("salary credit is a credit filed as salary", () => {
  const row = parseMessage(
    "INR 92,000.00 credited to your A/c XX1234 on 01-Nov-2026 by NEFT from ACME TECHNOLOGIES PVT LTD SALARY NOV. Avl bal INR 1,02,450.00",
    TODAY,
  );
  assert.ok(row);
  assert.equal(row.kind, "credit");
  assert.equal(row.amountPaise, 9_200_000);
  assert.equal(row.category, "salary");
  assert.equal(row.channel, "bank");
  assert.equal(row.occurredOn, "2026-11-01");
});

test("several messages pasted on separate lines become separate rows", () => {
  const result = parseMessages(
    [
      "Paid Rs 250 to Zomato on PhonePe",
      "Paid Rs 60 to Chai Point via Google Pay",
      "Your OTP is 448812",
    ].join("\n"),
    TODAY,
  );
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].channel, "phonepe");
  assert.equal(result.rows[1].channel, "gpay");
});

test("dates read Indian day-first formats", () => {
  assert.equal(findDate("on 05/11/2026", TODAY), "2026-11-05");
  assert.equal(findDate("on 5-Nov-26", TODAY), "2026-11-05");
  assert.equal(findDate("on 20 Dec", TODAY), "2025-12-20");
});

test("bank statement CSV with debit and credit columns and UPI narration", () => {
  const csv = [
    "Account statement for XX1234",
    "Txn Date,Value Date,Narration,Chq/Ref No,Withdrawal Amt,Deposit Amt,Closing Balance",
    '01/11/26,01/11/26,NEFT-ACME TECHNOLOGIES-SALARY,N3051,,"92,000.00","1,02,450.00"',
    "03/11/26,03/11/26,UPI/631845220917/ZEPTO/zepto@ybl/Payment,631845220917,734.00,,1,01,716.00",
    "04/11/26,04/11/26,UPI/DR/632011457788/BESCOM/HDFC/bescom@hdfcbank,632011457788,2146.00,,99570.00",
  ].join("\n");
  const result = parseStatement(csv, TODAY);
  assert.equal(result.error, undefined);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[0].kind, "credit");
  assert.equal(result.rows[0].category, "salary");
  assert.equal(result.rows[1].payee, "Zepto");
  assert.equal(result.rows[1].category, "groceries");
  assert.equal(result.rows[1].amountPaise, 73400);
  assert.equal(result.rows[2].payee, "Bescom");
  assert.equal(result.rows[2].category, "bills");
  assert.equal(result.rows[2].ref, "632011457788");
  assert.equal(result.rows[0].payee, "Acme Technologies");
});

test("hyphenated UPI and NEFT narrations keep the merchant name", () => {
  const csv = [
    "Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance",
    "14/11/26,UPI-ZEPTO MARKETPLACE-zepto@ybl-YESB0000001-512233445566-UPI,512233445566,812.00,,10000.00",
    "13/11/26,NEFT CR-ACME TECH PVT LTD-SALARY,N123456,,92000.00,101000.00",
  ].join("\n");
  const result = parseStatement(csv, TODAY);
  assert.equal(result.rows[0].payee, "Zepto Marketplace");
  assert.equal(result.rows[0].ref, "512233445566");
  assert.equal(result.rows[1].payee, "Acme Tech Pvt Ltd");
  assert.equal(result.rows[1].category, "salary");
});

test("Every Rupee export reads back in", () => {
  const csv = [
    "Date,Type,Amount,App,Category,Payee,Note,Source,Ref",
    "2026-11-02,Spend,486.50,Google Pay,Food,Swiggy,,manual,",
    "2026-11-01,Credit,92000,Bank,Salary,Salary,,manual,",
  ].join("\n");
  const result = parseStatement(csv, TODAY);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].kind, "debit");
  assert.equal(result.rows[0].channel, "gpay");
  assert.equal(result.rows[0].payee, "Swiggy");
  assert.equal(result.rows[0].amountPaise, 48650);
  assert.equal(result.rows[1].kind, "credit");
  assert.equal(result.rows[1].category, "salary");
});
