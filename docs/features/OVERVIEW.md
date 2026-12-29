# travel-expense: feature overview for factory runs

The product context lives in [features/OVERVIEW.md](../../features/OVERVIEW.md); read its sections 1 to 3 as this
file's sections 1 to 3. Only the points below are added here, because factory runs read this path.

## 1. Product Overview

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 1.

## 2. Confirmed Requirements

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 2, as amended by the decisions in
[the build order amendment](../../doc/requirements/2026-12-29-build-order-amendment.md). Where they differ, the
amendment wins.

## 3. Assumptions to Confirm

See [features/OVERVIEW.md](../../features/OVERVIEW.md) section 3.

## 4. Feature Index

Features 001 to 031 are indexed in [features/OVERVIEW.md](../../features/OVERVIEW.md) section 4. Work built by the
factory is listed here.

| Feature | Story |
| ------- | ----- |
| Patched Next.js and a clean fresh install | [patched-framework-fresh-install](patched-framework-fresh-install/story.md) |
| Members keep their place in a trip | [keep-trip-access](keep-trip-access/story.md) |
| Say what happens to friends before doing it | [warn-before-affecting-friends](warn-before-affecting-friends/story.md) |
| Payments and splits recorded once and complete | [record-shared-money-once](record-shared-money-once/story.md) |
| A new currency never reuses old money | [safe-country-change](safe-country-change/story.md) |
| Expense entry that records what was meant | [reliable-expense-entry](reliable-expense-entry/story.md) |
