"use client";

import { getSupportedCurrencies } from "@/lib/countries";
import {
  PAYMENT_METHODS,
  type ExpenseFormValues,
  type ExpenseValidationResult,
} from "@/lib/expenses";
import Field from "@/components/Field";

const ADD_NEW_CATEGORY = "__add_new_category__";

/**
 * The seven fields of an expense, laid out the same for a solo and a shared trip. Fully
 * controlled. With `onAddCategory`, the category list starts with "+ Add New".
 */
export default function ExpenseFields({
  values,
  onChange,
  errors,
  dateWarning,
  categoryNames,
  onAddCategory,
}: {
  values: ExpenseFormValues;
  onChange: (values: ExpenseFormValues) => void;
  errors: ExpenseValidationResult["errors"];
  dateWarning?: string;
  categoryNames: string[];
  onAddCategory?: () => void;
}) {
  return (
    <div className="card flex flex-col gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-start gap-3">
        <Field id="amount" label="Amount" error={errors.amount}>
          {(control) => (
            <input
              {...control}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={values.amount}
              onChange={(e) => onChange({ ...values, amount: e.target.value })}
              className="min-h-14 font-mono text-2xl font-semibold"
            />
          )}
        </Field>
        <Field id="currency" label="Currency" error={errors.currency}>
          {(control) => (
            <select
              {...control}
              value={values.currency}
              onChange={(e) => onChange({ ...values, currency: e.target.value })}
              className="min-h-14 font-mono font-medium"
            >
              <option value="">Select a currency</option>
              {getSupportedCurrencies().map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <Field id="category" label="Category" error={errors.category}>
        {(control) => (
          <select
            {...control}
            value={values.category}
            onChange={(e) => {
              if (onAddCategory && e.target.selectedIndex === 0) {
                onAddCategory();
                return;
              }
              onChange({ ...values, category: e.target.value });
            }}
          >
            {onAddCategory && <option value={ADD_NEW_CATEGORY}>+ Add New</option>}
            <option value="">Select a category</option>
            {categoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <div className="grid items-start gap-4 sm:grid-cols-2 sm:gap-3">
        <Field id="date" label="Date" error={errors.date} warning={dateWarning}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={values.date}
              onChange={(e) => onChange({ ...values, date: e.target.value })}
            />
          )}
        </Field>
        <Field id="paymentMethod" label="Payment method" error={errors.paymentMethod}>
          {(control) => (
            <select
              {...control}
              value={values.paymentMethod}
              onChange={(e) => onChange({ ...values, paymentMethod: e.target.value })}
            >
              <option value="">Select a payment method</option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <Field id="location" label="Location" error={errors.location}>
        {(control) => (
          <input
            {...control}
            type="text"
            value={values.location}
            onChange={(e) => onChange({ ...values, location: e.target.value })}
          />
        )}
      </Field>

      <Field id="description" label="Description (optional)">
        {(control) => (
          <input
            {...control}
            type="text"
            value={values.description}
            onChange={(e) => onChange({ ...values, description: e.target.value })}
          />
        )}
      </Field>
    </div>
  );
}
