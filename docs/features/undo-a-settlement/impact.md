# Settlement History And Undo — Impact

> Spec: [spec.md](spec.md). Date: 2026-12-29.

## Files

| Path | Class | Verified | Callers affected | Why |
| ---- | ----- | -------- | ---------------- | --- |
| `prisma/schema.prisma` | change | opened | generated client | Three nullable columns on `Settlement` |
| `prisma/migrations/20261230040000_add_settlement_history/migration.sql` | add | `git ls-files prisma`: free; listed under this slice's `Adds:` | design test B9 | Additive migration |
| `lib/types.ts` | change | opened | importers unaffected | `SharedSettlement` |
| `lib/balances.ts` | change | opened | `tripLedger`, settlements route, `TripBalances`, `ConfirmSettleBalance`, `paymentRetry` | `maySettle`, `settlements` on `TripBalancesData`, `undoSettlement` |
| `lib/tripLedger.ts` | change | opened; grep | balances, settlements and exchange-rates routes; the trip and single-expense routes use other exports, unchanged | `loadBalancesReply`; netting leaves undone rows out |
| `lib/tripErrors.ts` | change | opened | `tripApi`, `TripLoadState`, routes | `not-your-settlement` |
| `app/api/trips/[id]/balances/route.ts` | change | opened | `fetchTripBalances` | Reply from the one builder |
| `app/api/trips/[id]/settlements/route.ts` | change | opened | `settleBalance`; API calls in older specs | `maySettle`, `recordedBy`, reply |
| `app/api/trips/[id]/settlements/[settlementId]/undo/route.ts` | add | `git ls-files app/api`: free; in `Adds:` | design tests B2, B3, B8 | Undo |
| `components/TripBalances.tsx` | change | opened | `app/trips/[token]/balances/page.tsx` | Offers by `maySettle`; renders the history |
| `components/SettlementHistory.tsx` | add | `git ls-files components`: free; in `Adds:` | none yet | History and Undo |
| `e2e/undo-a-settlement.spec.ts` | add | `git ls-files e2e`: free | none | This slice's tests |
| `e2e/show-members-by-name.spec.ts` | change | opened `expectOneBalance` (main-wide list items) and E2E-23 (settles first) | E2E-17 and E2E-23 use it | Spec D14 |
| `e2e/support/sharedTrips.ts`, `e2e/support/database.ts` | change | opened | many specs import them | Only for helpers the new rows share |
| `REFERENCE.md` | change | grep for "settle" | none | Orientation map |
| `app/api/trips/[id]/exchange-rates/route.ts` | read-only | opened: calls `hasSettlement` | — | Unchanged (spec D7) |
| `app/trips/[token]/balances/page.tsx` | read-only | opened | — | Only passes the token |
| `hooks/useSharedTrip.ts`, `components/ConfirmPanel.tsx`, `lib/tripAccess.ts`, `lib/tripLock.ts`, `lib/money.ts`, `lib/localDate.ts`, `lib/membership.ts` | read-only | opened (`membership`: `TripViewer.optionId`) | — | Reused as they are |
| `components/ConfirmSettleBalance.tsx`, `lib/paymentRetry.ts` | read-only | opened | — | Unchanged |
| `lib/storage.ts`, `package.json`, merged folders under `prisma/migrations/` | don't-touch | — | — | No storage, dependency or old-migration change |
| `lib/expenseRecord.ts`, `lib/expenseInput.ts` | change | opened; grep for importers | the two expense routes, `lib/tripLedger.ts` | Thermos fix Q0: expense writes and refusals get one home |
| `app/api/trips/[id]/expenses/route.ts`, `app/api/trips/[id]/expenses/[expenseId]/route.ts` | change | opened | `lib/sharedExpenses.ts` client calls; API calls in e2e | Q0: guard, parse, check and reply only |
| `components/SharedExpenseDetail.tsx` | change | opened the failure branches | the expense page | Q0: `isUnconfirmed` |
| `components/TripFields.tsx`, `components/TripSetupForm.tsx`, `components/TripEditForm.tsx` | change | opened; grep for importers | `app/page.tsx`, `app/trip/new`, `app/trip/edit`, `SharedTripEdit` | Q0: `DateRangeFields` |
| `docs/requirements/shared-money-design.md` | change | opened the module lines | the design tests read no module line | Q0: the two modules' roles and imports |
| `app/api/trips/[id]/participants/[participantId]/route.ts` | change | opened | `lib/participants.ts`; rename tests in `show-members-by-name` | R2: `actorOf`, no behaviour change |
| `lib/tripPeople.ts` | change | opened | the trip API routes and `lib/tripLedger.ts` | R2: adds `isFormer`; the rest reused |
| `lib/expenseDraft.ts`, `components/SharedExpenseForm.tsx`, `components/SharedExpenseEditor.tsx` | change | opened | the record page; `SharedExpenseDetail` uses the editor | R2: the record form handles `members-changed`; a removed person there gets 409, not 400, from `POST` |
| `e2e/shared-money-thermos-r2.spec.ts` | add | `git ls-files e2e`: free | none | R2 tests |

## Safety facts

| Change | Safety fact | Level reached (1–5) | Proof |
| ------ | ----------- | ------------------- | ----- |
| Leaving undone rows out of netting | `lib/tripLedger.ts`'s `loadTripBalances` is the only place stored settlements are netted | 3 | grep for `getTripBalances(` and `loadTripBalances`: one netting call, in `tripLedger`; its callers are the balances and settlements routes |
| Migration | Code already live works with the new columns: all nullable with no default, and its `settlement.create` omits them | 3 | `app/api/trips/[id]/settlements/route.ts:97` writes only trip, parties, amount and key |
| Old rows | A row with the three columns null is netted and shown as before | 3 | `lib/tripLedger.ts:92-117` maps only parties and amount; proved by E2E-07 |
| Retry after undo | The key look-up has no filter besides trip and key, so it finds undone rows | 2 | `app/api/trips/[id]/settlements/route.ts:75-80`; proved by E2E-06 |
| Who may settle | No older test settles as a third member | 3 | Walked each `/settlements` call and "Settle" click in `e2e/`: 022, record-shared-money-once, safety-batch-acceptance, safety-batch-thermos-b2, correct-shared-expenses, keep-trip-details-current, keep-trip-access, record-several-payers, show-members-by-name all act as a party or the creator. Step 1 Stop-if |
| `settlements` added to the reply | No test or caller compares the whole reply strictly | 3 | grep: `reliable-expense-entry.spec.ts:313` compares `.balances` only; `keep-trip-details-current.spec.ts:638` uses `toMatchObject` |
| History list on the Balances page | Older locators stay single: most are scoped to the balances container or filter on "owes" | 3 | 021 and 022 scope to the heading's parent; others filter by "owes". The exception is `expectOneBalance` (spec D14). Step 2 Stop-if |
| Currency lock | An undone settlement still counts for `isCurrencyFixed` | 2 | read `lib/tripLedger.ts:19-36`: no filter; E2E-10 proves the scenario, where the deleted expense row alone already fixes the currency |

**Risks**

- Rolling the app back after an undo: the old code nets undone rows again, so an undone payment counts once more
  (`lib/tripLedger.ts:92`). Unlikely; no data is lost and redeploying restores it. Accepted, as the columns are additive.
- A page opened before the release still shows "Settle" on others' lines; a third member pressing it is now refused and,
  not knowing the code, shows the "Could not reach the server" sentence (`lib/tripApi.ts:84`). Nothing is recorded; a
  reload fixes it.
- A netted line can join two people who never shared an expense; only they and the creator may settle it. That is the
  intent's rule.

**Cleared**

- `rate-needs-confirmation` and the currency lock: untouched code, spec D7.
- Local storage: nothing new is saved on the device.
- Former members' names: `lib/tripPeople.ts` `nameOf` reads `FormerMember`; `Settlement` ids have no foreign key, so
  they survive a removal.

**Before merge**

- An old row (no new columns) reads the same and can be undone: E2E-07, E2E-19.
- A third member is refused by the API, not just the screen: E2E-03.
- The owner applies the migration to production before merging (intent §7).
