# Factory log: record-several-payers

Rendered by `npm run factory -- close` (or `log`) from events.jsonl, the DONE worker reports and completion.md. Do not edit.

## Events

| Time | Type | Step | Station | Attempt | Outcome | Model | Tokens in/out/cache read/cache write | Duration |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-29T09:31:58.303Z | dispatch | - | story-write | 1 | done | claude-sonnet-5-6 | 12/8864/174978/55513 | 57.7s |
| 2026-12-29T09:36:16.048Z | dispatch | - | story-write | 2 | done | claude-sonnet-5-6 | 10/4489/101386/30490 | 29.4s |
| 2026-12-29T20:21:16.962Z | dispatch | - | spec-write | 1 | done | claude-sonnet-5-6 | 28/50573/1845912/211906 | 328.2s |
| 2026-12-29T20:23:45.892Z | dispatch | - | spec-verify | 1 | fail | claude-sonnet-5-6 | 16/23031/592594/155644 | 147.3s |
| 2026-12-29T20:26:31.769Z | dispatch | - | spec-cold-read | 1 | fail | claude-sonnet-5-6 | 22/25398/793477/129824 | 164.6s |
| 2026-12-29T20:27:49.606Z | dispatch | - | spec-revise | 1 | done | claude-sonnet-5-6 | 20/12259/732258/102338 | 76.6s |
| 2026-12-29T20:29:41.182Z | dispatch | 1 | tests | 1 | done | claude-sonnet-5-6 | 22/13431/704329/91983 | 96.7s |
| 2026-12-29T20:34:04.257Z | red | 1 | - | - | pass | - | - | - |
| 2026-12-29T20:41:15.344Z | dispatch | 1 | implement | 1 | done | claude-sonnet-5-6 | 16/29007/650962/120989 | 430.0s |
| 2026-12-29T20:45:38.563Z | gate | 1 | - | - | pass | - | - | - |
| 2026-12-29T20:47:34.930Z | dispatch | 1 | risk-review | 1 | pass | claude-sonnet-5-6 | 22/16335/799698/113491 | 115.6s |
| 2026-12-29T20:47:35.153Z | commit | 1 | - | 1 | committed | - | - | - |
| 2026-12-29T20:53:28.298Z | dispatch | 2 | tests | 1 | done | claude-sonnet-5-6 | 20/25988/809037/111252 | 350.0s |
| 2026-12-29T20:59:23.787Z | red | 2 | - | - | pass | - | - | - |
| 2026-12-29T21:08:11.465Z | dispatch | 2 | implement | 1 | done | claude-sonnet-5-6 | 26/24697/1225248/124313 | 526.7s |
| 2026-12-29T21:11:30.400Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T21:12:32.114Z | dispatch | 2 | risk-review | 1 | pass | claude-sonnet-5-6 | 10/8722/222006/112261 | 60.7s |
| 2026-12-29T21:12:32.322Z | commit | 2 | - | 1 | committed | - | - | - |
| 2026-12-29T21:13:17.474Z | completion | 2 | - | - | e2e-pass | - | - | - |
| 2026-12-29T21:15:03.021Z | dispatch | - | feature-review | 1 | fail | claude-sonnet-5-6 | 12/15807/417292/172560 | 104.8s |
| 2026-12-29T21:15:03.022Z | completion | 2 | - | - | review-fix | - | - | - |
| 2026-12-29T21:19:01.618Z | dispatch | 2 | fix | 2 | done | claude-sonnet-5-6 | 16/5825/410609/51262 | 237.6s |
| 2026-12-29T21:22:13.527Z | gate | 2 | - | - | pass | - | - | - |
| 2026-12-29T21:22:54.177Z | dispatch | 2 | risk-review | 2 | pass | claude-sonnet-5-6 | 14/5873/302095/72914 | 39.9s |
| 2026-12-29T21:22:54.369Z | commit | 2 | - | 2 | committed | - | - | - |
| 2026-12-29T21:26:04.045Z | dispatch | - | feature-review | 2 | pass | claude-sonnet-5-6 | 20/20448/1198758/194006 | 143.1s |
| 2026-12-29T21:26:04.061Z | completion | 2 | - | - | review-pass | - | - | - |

## Steps

| Step | Attempts | Outcome |
| --- | --- | --- |
| 1 | 1 | committed |
| 2 | 2 | committed |

## Decisions and deviations

### Step 1

- Decision (implement a1): [auto] The new table's relation on Participant is named ExpensePayerRow (field expensePayments), because the name ExpensePayer is already used by the relation for Expense.payer.
- Decision (implement a1): [auto] toPayerWrite, toPersonRows, payersOf and the shared include EXPENSE_PEOPLE live in lib/expenseRecord.ts, and keepDeparted in the PATCH route is the one rewrite used for both shares and payers.
- Decision (implement a1): [auto] checkExpenseMoney skips the below-fixed test for shares when the amount, currency and shares are all as stored, so old data with duplicate departed rows can still be edited as before.
- Decision (implement a1): [auto] A sole payer who stays the same person leaves the payer columns untouched, so a departed payer keeps their stored link and name.
- Decision (implement a1): [auto] validatePayers was added to lib/sharedExpenses.ts as the Contract describes, but nothing calls it yet because the form is not part of this Step.
- Decision (implement a1): [auto] Until the form sends payers, saving an edit of a several-payer expense from the current editor is answered with 'expense changed' (D14), so no payer can be dropped.
- Deviation (implement a1): The older specs and the e2e/support files listed in the Step were not changed, because none of the older specs run in Verify failed. The locked spec e2e/record-several-payers.spec.ts was not edited.

### Step 2

- Decision (implement a1): [auto] `PersonAmounts` takes its figure column as one `amount` prop that is either shown values or typed boxes, and both "Split among" and "Amounts paid" use it.
- Decision (implement a1): [auto] `AttributionFields` receives all of `PayerFields`' props as one `payers` object, and the editor builds it in a small `payerFields` helper.
- Decision (implement a1): [auto] "Who paid" counts as untouched when the radio choice, the ticked people and the ticked people's typed amounts match `draftOf` (plus the chosen payer in one-person mode), and the stored payers are then sent as stored.
- Decision (implement a1): [auto] `checkDraft` now gets the even preview amounts from `previewAmounts` and the split result from `checkSplit`, so the split error and the payer error are worked out separately.
- Decision (implement a1): [auto] A ticked person's name may break anywhere, so a 50-character name fits a 360px screen.
- Deviation (implement a1): `components/SharedExpenseForm.tsx` is unchanged, because `newDraft` and the editor already give the record screen everything it needs.
- Deviation (implement a1): I did not edit the listed e2e files or support files. The older specs pass as they are, and `e2e/record-several-payers.spec.ts` already had uncommitted changes when I started.
- Deviation (implement a1): `SharedExpenseDetail.tsx` only gained the departed payments it passes to the editor, because Step 1 had already built the "Paid by" section and the shared list component.
- Deviation (implement a1): `lib/sharedExpenses.ts` only gained the optional `payers` field on the create payload type, because the payer rules were already there from Step 1.
- Decision (fix a2): [auto] `RadioBoxes` is exported from `components/PayerFields.tsx` rather than a new file, so the fix stays inside the Step's listed files.
- Decision (fix a2): [auto] `checkDraft` delegates to two private helpers, `refusedErrors` for the departed-money refusal and `moneyErrors` for the split and payer errors.
- Deviation (fix a2): The "Who paid" radios now carry the values `one` and `several` in the DOM, where they had no explicit value before; nothing visible changes.

## Totals

- Events: 27
- Wall time: 11h 54m 6s (first to last event)

| Model | In | Out | Cache read | Cache write |
| --- | --- | --- | --- | --- |
| claude-sonnet-5-6 | 286 | 290747 | 10980639 | 1850746 |

## Completion

### Summary

An expense in a shared trip can now have more than one payer, each with an exact amount; the amounts must add up to the
total. One payer stays the default. Balances net each payer's amount.

### Verification

Build and the slice's Playwright spec passed, both Steps had a risk review, and the final feature review passed.

### Manual checks pending

- Apply this goal's migrations to production before merging (`npx prisma migrate deploy`).

### Follow-ups

- When a departed payment disables "One person paid", the choice box does not look disabled (only the radio does).
- An expense whose only payer has left keeps the one-payer rule (that person stays payer unless someone else is picked).
