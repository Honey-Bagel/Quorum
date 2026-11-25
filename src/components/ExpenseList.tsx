"use client";

/**
 * Expenses — what the group paid together, and how each thing divides.
 *
 * Ported from mockups/expenses.html: a table that becomes stacked cards on a
 * phone, filter pills, and a detail panel whose `SplitEditor` writes the
 * split — who is on it, and the comp's ± weight stepper or exact amounts.
 *
 * Invariant 3: every share on this screen comes from `splitCents`, the same
 * function the settle-up screen reads — from the server for saved splits, and
 * from the same import for the split editor's live preview. Nothing here
 * divides money any other way.
 *
 * Every amount is in the trip's currency (`currency`). An expense entered in
 * another currency also shows the original and the rate it was converted at.
 *
 * Invariant 6: inclusion is never carried by colour. The selected row has a
 * left bar *and* `aria-selected`; an excluded member has the word "Excluded"
 * and a switch whose state is in `aria-checked`, not in its fill.
 */

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import { clearIntent, onIntent, peekIntent } from "@/lib/intent";
import { useActionSuccess } from "@/components/useActionSuccess";
import Link from "next/link";
import {
    Bed,
    CalendarCheck,
    Car,
    Check,
    CircleAlert,
    Minus,
    Pencil,
    Plus,
    Receipt,
    Ticket,
    Trash2,
    Utensils,
    X,
    type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarStack } from "@/components/Avatar";
import { CurrencySelect } from "@/components/CurrencySelect";
import {
    deleteExpense,
    saveExpense,
    saveExpenseSplit,
    type DeleteExpenseState,
    type ExpenseFormState,
} from "@/app/trips/[tripId]/expenses/actions";
import { EXPENSE_CATEGORIES, categoryIconName } from "@/lib/expense-categories";
import { minorToInput, parseAmountToMinor } from "@/lib/money";
import { money } from "@/lib/format";
import { splitCents } from "@/lib/burden";
import { amountPlaceholder, conversionNote } from "@/lib/currency-entry";
import {
    WEIGHT_MAX,
    WEIGHT_MIN,
    formatWeight,
    looksLikeExactAmounts,
    stepWeight,
} from "@/lib/expense-split";

const EMPTY_SAVE: ExpenseFormState = {};
const EMPTY_MUTATION: DeleteExpenseState = {};

/* --- Shapes the server page hands down ----------------------------------- */

export interface ExpenseMemberView {
    userId: string;
    displayName: string;
    colorIndex: number;
}

export interface ExpenseShareView extends ExpenseMemberView {
    weight: number;
    shareCents: number;
}

export interface ExpenseView {
    id: string;
    description: string;
    category: string | null;
    /** Trip-currency minor units. */
    amountCents: number;
    /** Set when entered in another currency: as typed, its code, the rate applied. */
    originalAmountMinor: number | null;
    originalCurrency: string | null;
    fxRate: string | null;
    /** Preformatted server-side in the trip's zone — invariant 2. */
    dateLabel: string;
    /** "2026-10-26", for seeding the edit form's date input. */
    dateValue: string;
    payer: ExpenseMemberView;
    shares: ExpenseShareView[];
    excluded: ExpenseMemberView[];
    orphaned: boolean;
    /** True while a confirmed activity keeps this in step with its RSVPs. */
    fromActivity: boolean;
}

const CATEGORY_ICON: Record<string, LucideIcon> = {
    bed: Bed,
    utensils: Utensils,
    car: Car,
    ticket: Ticket,
    receipt: Receipt,
};

function iconFor(category: string | null): LucideIcon {
    return CATEGORY_ICON[categoryIconName(category)] ?? Receipt;
}

/* --- Screen -------------------------------------------------------------- */

export function ExpenseList({
    tripId,
    expenses,
    roster,
    viewerUserId,
    totalCents,
    categories,
    todayValue,
    currency,
}: {
    tripId: string;
    expenses: ExpenseView[];
    roster: ExpenseMemberView[];
    viewerUserId: string;
    totalCents: number;
    categories: string[];
    /** Today at the destination, "2026-10-26" — the new-expense default. */
    todayValue: string;
    /** The trip's base currency: every amount here is in its minor units. */
    currency: string;
}) {
    const [category, setCategory] = useState<string | null>(null);
    const [payerId, setPayerId] = useState<string>("");
    const [selectedId, setSelectedId] = useState<string | null>(null);

    // `key` bumps on every open so the dialog remounts with a fresh draft;
    // syncing props into state in an effect is what the lint rules reject.
    const [dialog, setDialog] = useState<{
        open: boolean;
        expense: ExpenseView | null;
        key: number;
    }>(() => ({ open: Boolean(peekIntent(tripId, "expenses")), expense: null, key: 0 }));

    // "Log an expense" from the command palette: consumed on mount, and
    // caught live when the palette fires while this screen is open.
    useEffect(() => {
        clearIntent(tripId, "expenses");
        return onIntent(tripId, "expenses", () =>
            setDialog((d) => ({ open: true, expense: null, key: d.key + 1 })),
        );
    }, [tripId]);

    const visible = useMemo(
        () =>
            expenses.filter(
                (e) =>
                    (category === null || e.category === category) &&
                    (payerId === "" || e.payer.userId === payerId),
            ),
        [expenses, category, payerId],
    );

    // Derived, not stored: a selected expense that a filter has hidden, or that
    // was just deleted, resolves to null rather than leaving a stale panel up.
    const selected = visible.find((e) => e.id === selectedId) ?? null;

    function openDialog(expense: ExpenseView | null) {
        setDialog((d) => ({ open: true, expense, key: d.key + 1 }));
    }

    return (
        <div className="flex flex-col gap-5">
            {/* ===== Page header ===== */}
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="q-page-title">Expenses</h1>
                    <p className="q-caption mt-1.5 tabular">
                        {expenses.length === 0
                            ? "Nothing logged yet"
                            : `${money(totalCents, { currency })} logged across ${expenses.length} ${
                                  expenses.length === 1 ? "expense" : "expenses"
                              }`}
                    </p>
                </div>
                <button
                    type="button"
                    className="q-btn q-btn-primary"
                    onClick={() => openDialog(null)}
                >
                    <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                    Add expense
                </button>
            </div>

            {expenses.length === 0 ? (
                <EmptyExpenses onAdd={() => openDialog(null)} />
            ) : (
                <>
                    {/* ===== Filters ===== */}
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div
                            className="flex flex-wrap items-center gap-2.5"
                            role="group"
                            aria-label="Filter expenses"
                        >
                            <button
                                type="button"
                                className="q-pill"
                                aria-pressed={category === null}
                                onClick={() => setCategory(null)}
                            >
                                All <span className="q-pill-count tabular">{expenses.length}</span>
                            </button>
                            {categories.map((c) => (
                                <button
                                    key={c}
                                    type="button"
                                    className="q-pill"
                                    aria-pressed={category === c}
                                    onClick={() => setCategory(category === c ? null : c)}
                                >
                                    {c}
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-3">
                            <label className="q-sr-only" htmlFor="paid-by">
                                Filter by payer
                            </label>
                            <div className="q-pill !rounded-lg !py-0 !px-0 overflow-hidden">
                                <select
                                    id="paid-by"
                                    className="bg-transparent py-2.5 pl-3.5 pr-9 text-[13px] font-medium appearance-none cursor-pointer"
                                    value={payerId}
                                    onChange={(e) => setPayerId(e.target.value)}
                                >
                                    <option value="">Paid by: Anyone</option>
                                    {roster.map((m) => (
                                        <option key={m.userId} value={m.userId}>
                                            Paid by: {firstName(m.displayName)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {visible.length === 0 ? (
                        <section className="q-card p-6">
                            <p className="text-[14px] font-medium">
                                No expenses match those filters.
                            </p>
                            <button
                                type="button"
                                className="q-btn q-btn-secondary mt-4"
                                onClick={() => {
                                    setCategory(null);
                                    setPayerId("");
                                }}
                            >
                                Clear filters
                            </button>
                        </section>
                    ) : (
                        <ExpenseTable
                            expenses={visible}
                            selectedId={selected?.id ?? null}
                            onSelect={setSelectedId}
                            currency={currency}
                        />
                    )}
                </>
            )}

            {selected && (
                <ExpenseDetailPanel
                    key={selected.id}
                    tripId={tripId}
                    expense={selected}
                    memberCount={roster.length}
                    viewerUserId={viewerUserId}
                    onClose={() => setSelectedId(null)}
                    onEdit={() => openDialog(selected)}
                    currency={currency}
                />
            )}

            {dialog.open && (
                <ExpenseDialog
                    key={dialog.key}
                    tripId={tripId}
                    expense={dialog.expense}
                    roster={roster}
                    viewerUserId={viewerUserId}
                    todayValue={todayValue}
                    currency={currency}
                    onClose={() => setDialog((d) => ({ ...d, open: false }))}
                />
            )}
        </div>
    );
}

/* --- Table and phone cards ----------------------------------------------- */

function ExpenseTable({
    expenses,
    selectedId,
    onSelect,
    currency,
}: {
    expenses: ExpenseView[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    currency: string;
}) {
    return (
        <section
            className="q-card overflow-hidden q-responsive-table"
            aria-labelledby="expenses-heading"
        >
            <h2 id="expenses-heading" className="q-sr-only">
                All expenses
            </h2>

            <div
                className="overflow-x-auto"
                tabIndex={0}
                role="group"
                aria-label="Table, scrollable horizontally"
            >
                <table className="q-table min-w-[820px]">
                    <thead>
                        <tr>
                            <th scope="col" className="q-th">
                                Expense
                            </th>
                            <th scope="col" className="q-th">
                                Paid by
                            </th>
                            <th scope="col" className="q-th">
                                Date
                            </th>
                            <th scope="col" className="q-th">
                                Split
                            </th>
                            <th scope="col" className="q-th text-right">
                                Amount
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {expenses.map((e) => {
                            const Icon = iconFor(e.category);
                            const isSelected = e.id === selectedId;

                            return (
                                <tr
                                    key={e.id}
                                    className={isSelected ? "!bg-[var(--primary-tint)]" : ""}
                                    aria-selected={isSelected}
                                >
                                    <th scope="row" className="font-normal relative">
                                        {isSelected && (
                                            <span
                                                className="absolute left-0 inset-y-0 w-1 bg-[var(--primary)]"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <button
                                            type="button"
                                            className="flex items-center gap-3 text-left w-full"
                                            onClick={() => onSelect(e.id)}
                                        >
                                            <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0 bg-[var(--primary-tint)] text-[var(--primary)]">
                                                <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                                            </span>
                                            <span className="min-w-0">
                                                <span className="block text-[14px] font-semibold truncate">
                                                    {e.description}
                                                </span>
                                                <span className="block text-[13px] text-[var(--text-muted)]">
                                                    {e.category ?? "Uncategorised"}
                                                    {e.fromActivity && " · from an activity"}
                                                </span>
                                            </span>
                                            <span className="q-sr-only">
                                                — show split details
                                            </span>
                                        </button>
                                    </th>
                                    <td>
                                        <span className="flex items-center gap-2.5">
                                            <Avatar
                                                name={e.payer.displayName}
                                                colorIndex={e.payer.colorIndex}
                                                size="sm"
                                                decorative
                                            />
                                            <span className="text-[14px]">
                                                {firstName(e.payer.displayName)}
                                            </span>
                                        </span>
                                    </td>
                                    <td>
                                        <span className="text-[14px] tabular">{e.dateLabel}</span>
                                    </td>
                                    <td>
                                        <SplitCell expense={e} />
                                    </td>
                                    <td className="text-right">
                                        <span className="text-[14px] font-semibold tabular">
                                            {money(e.amountCents, { currency })}
                                        </span>
                                        {e.originalCurrency &&
                                            typeof e.originalAmountMinor === "number" && (
                                                <span className="block text-[12px] text-[var(--text-muted)] tabular">
                                                    {money(e.originalAmountMinor, {
                                                        currency: e.originalCurrency,
                                                    })}
                                                </span>
                                            )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Phone: the same rows as stacked cards. */}
            <ul className="q-stacked-card divide-y divide-[var(--border)]">
                {expenses.map((e) => {
                    const Icon = iconFor(e.category);

                    return (
                        <li
                            key={e.id}
                            className={e.id === selectedId ? "bg-[var(--primary-tint)]" : ""}
                        >
                            <button
                                type="button"
                                className="w-full text-left p-4"
                                onClick={() => onSelect(e.id)}
                            >
                                <span className="flex items-start justify-between gap-3">
                                    <span className="flex items-center gap-3 min-w-0">
                                        <span className="w-9 h-9 rounded-lg grid place-items-center shrink-0 bg-[var(--primary-tint)] text-[var(--primary)]">
                                            <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                                        </span>
                                        <span className="min-w-0">
                                            <span className="block text-[14px] font-semibold truncate">
                                                {e.description}
                                            </span>
                                            <span className="block text-[13px] text-[var(--text-muted)] tabular">
                                                {e.category ?? "Uncategorised"} · {e.dateLabel}
                                                {e.fromActivity && " · from an activity"}
                                            </span>
                                        </span>
                                    </span>
                                    <span className="text-right shrink-0">
                                        <span className="block text-[15px] font-semibold tabular">
                                            {money(e.amountCents, { currency })}
                                        </span>
                                        {e.originalCurrency &&
                                            typeof e.originalAmountMinor === "number" && (
                                                <span className="block text-[12px] text-[var(--text-muted)] tabular">
                                                    {money(e.originalAmountMinor, {
                                                        currency: e.originalCurrency,
                                                    })}
                                                </span>
                                            )}
                                    </span>
                                </span>

                                <span className="flex items-center justify-between gap-3 mt-3">
                                    <span className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
                                        <Avatar
                                            name={e.payer.displayName}
                                            colorIndex={e.payer.colorIndex}
                                            size="xs"
                                            decorative
                                        />
                                        Paid by {firstName(e.payer.displayName)}
                                    </span>
                                    <SplitCell expense={e} compact />
                                </span>
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}

/**
 * Who an expense is split between.
 *
 * The avatar stack is decorative — the count beside it is the real statement,
 * and the excluded count is spelled out rather than implied by a gap in the
 * stack (invariant 6).
 */
function SplitCell({ expense, compact = false }: { expense: ExpenseView; compact?: boolean }) {
    const people = expense.shares.map((s) => ({
        name: s.displayName,
        colorIndex: s.colorIndex,
    }));

    if (expense.orphaned) {
        return (
            <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-muted)]">
                <CircleAlert
                    size={15}
                    strokeWidth={1.75}
                    className="text-[var(--warning)] shrink-0"
                    aria-hidden="true"
                />
                Nobody
            </span>
        );
    }

    const count = `${expense.shares.length} ${expense.shares.length === 1 ? "person" : "people"}`;
    const excluded = expense.excluded.length;

    if (compact) {
        return (
            <span className="flex items-center gap-2">
                <AvatarStack people={people} size="xs" />
                <span className="text-[13px] text-[var(--text-muted)] tabular">
                    {count}
                    {excluded > 0 ? ` · ${excluded} excluded` : ""}
                </span>
            </span>
        );
    }

    return (
        <span className="flex items-center gap-3">
            <AvatarStack people={people} size="xs" />
            <span className="text-[13px] text-[var(--text-muted)] whitespace-nowrap">
                <span className="block tabular">{count}</span>
                {excluded > 0 && <span className="block tabular">{excluded} excluded</span>}
            </span>
        </span>
    );
}

function EmptyExpenses({ onAdd }: { onAdd: () => void }) {
    return (
        <section className="q-card p-5 sm:p-6">
            <div className="q-dashed p-8 text-center">
                <p className="text-[15px] font-medium">No expenses yet</p>
                <p className="q-caption mt-1.5 max-w-[46ch] mx-auto">
                    Log what the group pays for together — the rental, dinners, tickets.
                    Each one splits between whoever it was actually for, and counts toward
                    what the trip cost those people.
                </p>
                <button type="button" className="q-btn q-btn-primary mt-4" onClick={onAdd}>
                    <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                    Add the first expense
                </button>
            </div>
        </section>
    );
}

/* --- Detail panel -------------------------------------------------------- */

function ExpenseDetailPanel({
    tripId,
    expense,
    memberCount,
    viewerUserId,
    onClose,
    onEdit,
    currency,
}: {
    tripId: string;
    expense: ExpenseView;
    memberCount: number;
    viewerUserId: string;
    onClose: () => void;
    onEdit: () => void;
    currency: string;
}) {
    const titleId = useId();

    // Equal splits state one figure; an uneven one would be a lie as a single
    // number, so it names the range instead.
    const shareValues = expense.shares.map((s) => s.shareCents);
    const lowest = shareValues.length > 0 ? Math.min(...shareValues) : 0;
    const highest = shareValues.length > 0 ? Math.max(...shareValues) : 0;
    const even = lowest === highest;

    return (
        <aside className="q-panel" aria-labelledby={titleId}>
            <div className="p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 id={titleId} className="text-[20px] font-semibold break-words">
                            {expense.description}
                        </h2>
                        <p className="q-caption mt-1 tabular">
                            {firstName(expense.payer.displayName)} paid · {expense.dateLabel}
                        </p>
                    </div>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !p-2 -mt-1 -mr-1"
                        onClick={onClose}
                    >
                        <X size={20} strokeWidth={1.75} aria-hidden="true" />
                        <span className="q-sr-only">Close expense details</span>
                    </button>
                </div>

                <p className="q-stat-figure mt-5 tabular">
                    {money(expense.amountCents, { currency })}
                </p>
                <p className="q-caption mt-1">Total{expense.category ? ` · ${expense.category}` : ""}</p>
                {conversionNote(
                    expense.originalAmountMinor,
                    expense.originalCurrency,
                    expense.fxRate,
                ) && (
                    <p className="q-caption mt-0.5 tabular">
                        {conversionNote(
                            expense.originalAmountMinor,
                            expense.originalCurrency,
                            expense.fxRate,
                        )}
                    </p>
                )}

                <h3 className="q-stat-label mt-7 mb-3">Paid by</h3>
                <div className="flex items-center gap-3">
                    <Avatar
                        name={expense.payer.displayName}
                        colorIndex={expense.payer.colorIndex}
                        size="md"
                        decorative
                    />
                    <span className="text-[14px] font-medium flex-1 min-w-0 truncate">
                        {expense.payer.displayName}
                        {expense.payer.userId === viewerUserId && (
                            <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                        )}
                    </span>
                    <span className="text-[14px] font-semibold tabular">
                        {money(expense.amountCents, { currency })}
                    </span>
                </div>

                <h3 className="q-stat-label mt-7 mb-3">Split between</h3>
                <SplitEditor
                    // Remount when the stored split changes (a save, or someone
                    // else's edit arriving), so the draft starts from it.
                    key={expense.shares.map((s) => `${s.userId}:${s.weight}`).join("|")}
                    tripId={tripId}
                    expense={expense}
                    viewerUserId={viewerUserId}
                    currency={currency}
                />

                <div className="q-system-card mt-5" role="status" aria-live="polite">
                    <Receipt
                        size={18}
                        strokeWidth={1.75}
                        className="text-[var(--primary)] shrink-0"
                        aria-hidden="true"
                    />
                    <p className="text-[13px] font-medium tabular">
                        {expense.orphaned
                            ? "Nobody is on this split yet"
                            : `${expense.shares.length} of ${memberCount} sharing · ${
                                  even
                                      ? `${money(lowest, { currency })} each`
                                      : `${money(lowest, { currency })}–${money(highest, { currency })} each`
                              }`}
                    </p>
                </div>

                {expense.fromActivity && (
                    <div className="q-system-card mt-3">
                        <CalendarCheck
                            size={18}
                            strokeWidth={1.75}
                            className="text-[var(--primary)] shrink-0"
                            aria-hidden="true"
                        />
                        <p className="text-[13px]">
                            Added from a confirmed{" "}
                            <Link
                                href={`/trips/${tripId}/activities`}
                                className="underline underline-offset-2"
                            >
                                activity
                            </Link>
                            . It follows that activity&apos;s RSVPs until you edit it here.
                        </p>
                    </div>
                )}

                <button type="button" className="q-btn q-btn-secondary w-full mt-6" onClick={onEdit}>
                    <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
                    Edit expense
                </button>

                <DeleteExpenseButton
                    tripId={tripId}
                    expenseId={expense.id}
                    description={expense.description}
                    onDeleted={onClose}
                />
            </div>
        </aside>
    );
}

/**
 * Who an expense is split between, and in what proportion.
 *
 * The ± weight stepper from the comp, beside every included name, with each
 * person's resulting share shown live. Those live figures come from
 * `splitCents` — the same function the server, the burden chart and settle-up
 * all use — so what the editor previews is exactly what will be stored and
 * read back (invariant 3). Nothing here sums floats into money.
 *
 * Two modes:
 *   - Weights: relative, 0.5 to 10 in half steps. "2" pays twice what "1" does.
 *   - Exact amounts: type what each person pays. They must add up to the
 *     total; they are stored as weights equal to the amounts, which
 *     `splitCents` reproduces to the cent.
 *
 * Edits are a draft until "Save split", so a half-finished exact-amounts
 * entry never reaches the database. Switching someone off removes their row
 * on save; switching them on starts them at weight 1.
 *
 * Invariant 6: inclusion is a switch with `aria-checked` plus the word
 * "Excluded"; an exact-amounts total that does not add up says by how much,
 * with an icon, not just a red figure.
 */
function SplitEditor({
    tripId,
    expense,
    viewerUserId,
    currency,
}: {
    tripId: string;
    expense: ExpenseView;
    viewerUserId: string;
    currency: string;
}) {
    const action = saveExpenseSplit.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_SAVE);

    const everyone: ExpenseMemberView[] = useMemo(
        () => [
            ...expense.shares.map((s) => ({
                userId: s.userId,
                displayName: s.displayName,
                colorIndex: s.colorIndex,
            })),
            ...expense.excluded,
        ],
        [expense.shares, expense.excluded],
    );

    const initialWeights = useMemo(
        () => Object.fromEntries(expense.shares.map((s) => [s.userId, s.weight])),
        [expense.shares],
    );
    const initialMode: SplitMode = looksLikeExactAmounts(expense.shares) ? "exact" : "weights";

    const [mode, setMode] = useState<SplitMode>(initialMode);
    const [weights, setWeights] = useState<Record<string, number>>(initialWeights);
    const [exact, setExact] = useState<Record<string, string>>(() =>
        Object.fromEntries(
            expense.shares.map((s) => [s.userId, minorToInput(s.shareCents, currency)]),
        ),
    );

    const included = everyone.filter((m) => m.userId in weights);
    const excluded = everyone.filter((m) => !(m.userId in weights));

    // The live preview, through `splitCents` and nothing else.
    const preview = splitCents(
        expense.amountCents,
        included.map((m) => ({ userId: m.userId, weight: weights[m.userId] })),
    );

    const exactMinor: Record<string, number | null> = {};
    let exactSum = 0;
    let exactValid = included.length > 0;
    for (const m of included) {
        const parsed = parseAmountToMinor(exact[m.userId] ?? "", currency);
        const minor = typeof parsed === "number" && parsed > 0 ? parsed : null;
        exactMinor[m.userId] = minor;
        if (minor === null) exactValid = false;
        else exactSum += minor;
    }
    const exactRemaining = expense.amountCents - exactSum;

    const dirty =
        mode !== initialMode ||
        included.length !== expense.shares.length ||
        included.some((m) =>
            mode === "weights"
                ? weights[m.userId] !== initialWeights[m.userId]
                : exactMinor[m.userId] !==
                  expense.shares.find((s) => s.userId === m.userId)?.shareCents,
        );

    const canSave =
        dirty && included.length > 0 && (mode === "weights" || (exactValid && exactRemaining === 0));

    const payload =
        mode === "weights"
            ? JSON.stringify(Object.fromEntries(included.map((m) => [m.userId, weights[m.userId]])))
            : JSON.stringify(
                  Object.fromEntries(included.map((m) => [m.userId, exact[m.userId] ?? ""])),
              );

    function include(userId: string) {
        setWeights((w) => ({ ...w, [userId]: 1 }));
        setExact((e) => ({ ...e, [userId]: e[userId] ?? "" }));
    }

    function exclude(userId: string) {
        if (included.length <= 1) return;
        setWeights((w) => {
            const next = { ...w };
            delete next[userId];
            return next;
        });
    }

    function switchMode(next: SplitMode) {
        if (next === mode) return;
        if (next === "exact") {
            // Start from the shares the weights give right now, so switching
            // modes changes nothing until someone types.
            setExact(
                Object.fromEntries(
                    included.map((m) => [m.userId, minorToInput(preview[m.userId] ?? 0, currency)]),
                ),
            );
        } else if (looksLikeExactAmounts(included.map((m) => ({ userId: m.userId, weight: weights[m.userId] })))) {
            // Amount-sized weights would read as "4000" on a stepper; start
            // the stepper from an even split instead.
            setWeights(Object.fromEntries(included.map((m) => [m.userId, 1])));
        }
        setMode(next);
    }

    function reset() {
        setMode(initialMode);
        setWeights(initialWeights);
        setExact(
            Object.fromEntries(
                expense.shares.map((s) => [s.userId, minorToInput(s.shareCents, currency)]),
            ),
        );
    }

    return (
        <form action={formAction}>
            <input type="hidden" name="expenseId" value={expense.id} />
            <input type="hidden" name="mode" value={mode} />
            <input type="hidden" name="split" value={payload} />

            <div className="q-segmented mb-3.5" role="group" aria-label="How to split">
                <button
                    type="button"
                    className="q-segmented-btn"
                    aria-pressed={mode === "weights"}
                    onClick={() => switchMode("weights")}
                >
                    Weights
                </button>
                <button
                    type="button"
                    className="q-segmented-btn"
                    aria-pressed={mode === "exact"}
                    onClick={() => switchMode("exact")}
                >
                    Exact amounts
                </button>
            </div>

            <ul className="space-y-2.5">
                {included.map((m) => {
                    const first = firstName(m.displayName);
                    const weight = weights[m.userId];

                    return (
                        <li key={m.userId} className="flex items-center gap-2.5">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="sm"
                                decorative
                            />
                            <span className="text-[14px] font-medium flex-1 min-w-0 truncate">
                                {m.displayName}
                                {m.userId === viewerUserId && (
                                    <span className="text-[var(--text-muted)] font-normal">
                                        {" "}
                                        (you)
                                    </span>
                                )}
                            </span>

                            {mode === "weights" ? (
                                <>
                                    <span className="flex items-center border border-[var(--border-strong)] rounded-md shrink-0">
                                        <button
                                            type="button"
                                            className="px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
                                            aria-label={`Decrease ${first}'s share`}
                                            disabled={weight <= WEIGHT_MIN}
                                            onClick={() =>
                                                setWeights((w) => ({
                                                    ...w,
                                                    [m.userId]: stepWeight(w[m.userId], -1),
                                                }))
                                            }
                                        >
                                            <Minus size={15} strokeWidth={1.75} aria-hidden="true" />
                                        </button>
                                        <span
                                            className="px-1 text-[13px] font-semibold tabular w-[38px] text-center"
                                            aria-live="polite"
                                        >
                                            {formatWeight(weight)}
                                            <span className="q-sr-only">
                                                {" "}
                                                share weight for {m.displayName}
                                            </span>
                                        </span>
                                        <button
                                            type="button"
                                            className="px-2 py-1.5 text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40"
                                            aria-label={`Increase ${first}'s share`}
                                            disabled={weight >= WEIGHT_MAX}
                                            onClick={() =>
                                                setWeights((w) => ({
                                                    ...w,
                                                    [m.userId]: stepWeight(w[m.userId], 1),
                                                }))
                                            }
                                        >
                                            <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
                                        </button>
                                    </span>
                                    <span className="text-[14px] font-semibold tabular w-[64px] text-right shrink-0">
                                        {money(preview[m.userId] ?? 0, { currency })}
                                    </span>
                                </>
                            ) : (
                                <>
                                    <label htmlFor={`exact-${expense.id}-${m.userId}`} className="q-sr-only">
                                        Amount {m.displayName} pays, in {currency}
                                    </label>
                                    <input
                                        id={`exact-${expense.id}-${m.userId}`}
                                        inputMode="decimal"
                                        value={exact[m.userId] ?? ""}
                                        onChange={(e) =>
                                            setExact((x) => ({ ...x, [m.userId]: e.target.value }))
                                        }
                                        className={`q-input tabular !py-1.5 !px-2.5 w-[104px] shrink-0 text-right ${
                                            exactMinor[m.userId] === null ? "q-input-error" : ""
                                        }`}
                                    />
                                </>
                            )}

                            <IncludeSwitch
                                name={m.displayName}
                                included
                                disabled={included.length <= 1}
                                onToggle={() => exclude(m.userId)}
                            />
                        </li>
                    );
                })}
            </ul>

            {excluded.length > 0 && (
                <ul className="space-y-2.5 mt-3.5 pt-3.5 border-t border-[var(--border)]">
                    {excluded.map((m) => (
                        <li key={m.userId} className="flex items-center gap-2.5">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="sm"
                                decorative
                            />
                            <span className="text-[14px] flex-1 min-w-0 truncate text-[var(--text-muted)]">
                                {m.displayName}
                                {m.userId === viewerUserId && " (you)"}
                            </span>
                            <span className="q-tag q-tag-neutral">Excluded</span>
                            <IncludeSwitch
                                name={m.displayName}
                                included={false}
                                onToggle={() => include(m.userId)}
                            />
                        </li>
                    ))}
                </ul>
            )}

            {mode === "exact" && (
                <p
                    className={`mt-3 text-[13px] tabular flex items-start gap-1.5 ${
                        exactValid && exactRemaining === 0 ? "" : "text-[var(--text-muted)]"
                    }`}
                    role="status"
                    aria-live="polite"
                >
                    {exactValid && exactRemaining === 0 ? (
                        <>
                            <Check
                                size={15}
                                strokeWidth={2}
                                className="text-[var(--primary)] shrink-0 mt-px"
                                aria-hidden="true"
                            />
                            Adds up to {money(expense.amountCents, { currency })}.
                        </>
                    ) : (
                        <>
                            <CircleAlert
                                size={15}
                                strokeWidth={1.75}
                                className="text-[var(--warning)] shrink-0 mt-px"
                                aria-hidden="true"
                            />
                            {!exactValid
                                ? "Give everyone on the split an amount above zero."
                                : exactRemaining > 0
                                  ? `${money(exactRemaining, { currency })} left to assign of ${money(expense.amountCents, { currency })}.`
                                  : `${money(-exactRemaining, { currency })} over the ${money(expense.amountCents, { currency })} total.`}
                        </>
                    )}
                </p>
            )}

            {state.error && (
                <p className="q-form-error mt-3" role="alert">
                    <CircleAlert
                        size={15}
                        strokeWidth={1.75}
                        className="shrink-0 mt-px"
                        aria-hidden="true"
                    />
                    {state.error}
                </p>
            )}

            {dirty && (
                <div className="flex items-center gap-3 mt-4">
                    <button
                        type="submit"
                        className="q-btn q-btn-primary flex-1"
                        disabled={pending || !canSave}
                    >
                        {pending ? "Saving…" : "Save split"}
                    </button>
                    <button type="button" className="q-btn q-btn-secondary" onClick={reset}>
                        Discard
                    </button>
                </div>
            )}
        </form>
    );
}

type SplitMode = "weights" | "exact";

function IncludeSwitch({
    name,
    included,
    disabled,
    onToggle,
}: {
    name: string;
    included: boolean;
    disabled?: boolean;
    onToggle: () => void;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={included}
            disabled={disabled}
            onClick={onToggle}
            title={disabled ? "An expense has to be split between at least one person." : undefined}
            className={`w-10 h-[22px] rounded-full relative shrink-0 transition-colors disabled:opacity-60 ${
                included ? "bg-[var(--primary)]" : "bg-[var(--border-strong)]"
            }`}
        >
            <span
                className={`absolute top-[3px] w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                    included ? "left-[21px]" : "left-[3px]"
                }`}
                aria-hidden="true"
            />
            <span className="q-sr-only">
                {included ? `Remove ${name} from this expense` : `Include ${name} in this expense`}
            </span>
        </button>
    );
}

function DeleteExpenseButton({
    tripId,
    expenseId,
    description,
    onDeleted,
}: {
    tripId: string;
    expenseId: string;
    description: string;
    onDeleted: () => void;
}) {
    const action = deleteExpense.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_MUTATION);
    const [confirming, setConfirming] = useState(false);

    // The row is gone from the table behind the panel; close it rather than
    // leaving a panel describing something that no longer exists.
    useActionSuccess(state, () => onDeleted());

    if (!confirming) {
        return (
            <button
                type="button"
                className="q-btn q-btn-danger w-full mt-3"
                onClick={() => setConfirming(true)}
            >
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                Delete expense
            </button>
        );
    }

    return (
        <form action={formAction} className="mt-3">
            <input type="hidden" name="expenseId" value={expenseId} />
            <p className="q-caption">
                Delete “{description}” and its split? This cannot be undone.
            </p>
            <div className="flex items-center gap-3 mt-2">
                <button type="submit" className="q-btn q-btn-danger flex-1" disabled={pending}>
                    {pending ? "Deleting…" : "Yes, delete"}
                </button>
                <button
                    type="button"
                    className="q-btn q-btn-secondary"
                    onClick={() => setConfirming(false)}
                >
                    Cancel
                </button>
            </div>
            {state.error && <p className="q-form-error mt-2">{state.error}</p>}
        </form>
    );
}

/* --- Add / edit dialog --------------------------------------------------- */

interface Draft {
    description: string;
    payerUserId: string;
    /** As typed, in `currency`; converted to trip-currency minor units once, server-side. */
    amount: string;
    currency: string;
    category: string;
    date: string;
    sharedWith: string[];
}

function ExpenseDialog({
    tripId,
    expense,
    roster,
    viewerUserId,
    todayValue,
    currency: tripCurrency,
    onClose,
}: {
    tripId: string;
    expense: ExpenseView | null;
    roster: ExpenseMemberView[];
    viewerUserId: string;
    todayValue: string;
    currency: string;
    onClose: () => void;
}) {
    const action = saveExpense.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_SAVE);

    const [values, setValues] = useState<Draft>(() => ({
        description: expense?.description ?? "",
        // A new expense defaults to the viewer paying and everyone sharing —
        // the overwhelmingly common case, and both are one click to change.
        payerUserId: expense?.payer.userId ?? viewerUserId,
        // An expense typed in another currency reopens in that currency, so
        // an untouched re-save keeps its original amount and rate.
        amount: expense
            ? expense.originalCurrency && typeof expense.originalAmountMinor === "number"
                ? minorToInput(expense.originalAmountMinor, expense.originalCurrency)
                : minorToInput(expense.amountCents, tripCurrency)
            : "",
        currency: expense?.originalCurrency ?? tripCurrency,
        category: expense?.category ?? "",
        date: expense?.dateValue ?? todayValue,
        sharedWith: expense
            ? expense.shares.map((s) => s.userId)
            : roster.map((m) => m.userId),
    }));

    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);
    const titleId = useId();

    useActionSuccess(state, () => onClose());

    useEffect(() => {
        lastFocused.current = document.activeElement as HTMLElement | null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = previousOverflow;
            lastFocused.current?.focus();
        };
    }, []);

    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key === "Escape") {
                onClose();
                return;
            }

            if (e.key !== "Tab" || !dialogRef.current) return;

            const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), textarea, input:not([type="hidden"]), select, [tabindex]:not([tabindex="-1"])',
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        }

        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [onClose]);

    const errors = state.fieldErrors ?? {};

    function toggleMember(userId: string) {
        setValues((v) => ({
            ...v,
            sharedWith: v.sharedWith.includes(userId)
                ? v.sharedWith.filter((id) => id !== userId)
                : [...v.sharedWith, userId],
        }));
    }

    // A preview only — the server recomputes the real split through
    // `splitCents`, which is what gets stored and what settle-up reads.
    const shareCount = values.sharedWith.length;
    // Saving keeps every stored weight for people who stay on the expense,
    // so an uneven split must not be described as an even one.
    const unevenSplit = Boolean(
        expense && expense.shares.some((s) => s.weight !== expense.shares[0]?.weight),
    );

    return (
        <div
            className="q-scrim"
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                className="q-modal !max-w-[560px]"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                ref={dialogRef}
            >
                <div className="flex items-start justify-between gap-4 p-6 pb-4">
                    <div>
                        <h2 id={titleId} className="text-[20px] font-semibold">
                            {expense ? "Edit expense" : "Add expense"}
                        </h2>
                        <p className="q-caption mt-1">
                            Something the group paid for together.
                        </p>
                    </div>
                    <button
                        type="button"
                        className="q-btn q-btn-quiet !p-2 -mt-1 -mr-1"
                        onClick={onClose}
                    >
                        <X size={20} strokeWidth={1.75} aria-hidden="true" />
                        <span className="q-sr-only">Close dialog</span>
                    </button>
                </div>

                <form action={formAction} className="flex flex-col min-h-0">
                    <div className="px-6 pb-2 overflow-y-auto flex flex-col gap-5">
                        {expense && <input type="hidden" name="expenseId" value={expense.id} />}
                        <input
                            type="hidden"
                            name="sharedWith"
                            value={values.sharedWith.join(",")}
                        />

                        <div>
                            <label htmlFor="expense-description" className="q-label">
                                What was it
                            </label>
                            <input
                                id="expense-description"
                                name="description"
                                placeholder="Group dinner"
                                value={values.description}
                                onChange={(e) =>
                                    setValues((v) => ({ ...v, description: e.target.value }))
                                }
                                className={`q-input mt-1.5 ${
                                    errors.description ? "q-input-error" : ""
                                }`}
                                aria-describedby={
                                    errors.description ? "expense-description-error" : undefined
                                }
                            />
                            {errors.description && (
                                <p id="expense-description-error" className="q-form-error mt-1.5">
                                    <CircleAlert
                                        size={15}
                                        strokeWidth={1.75}
                                        className="shrink-0 mt-px"
                                        aria-hidden="true"
                                    />
                                    {errors.description}
                                </p>
                            )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="expense-amount" className="q-label">
                                    Amount
                                </label>
                                <div className="flex gap-2 mt-1.5">
                                    <input
                                        id="expense-amount"
                                        name="amount"
                                        inputMode="decimal"
                                        placeholder={amountPlaceholder(values.currency)}
                                        value={values.amount}
                                        onChange={(e) =>
                                            setValues((v) => ({ ...v, amount: e.target.value }))
                                        }
                                        className={`q-input tabular flex-1 min-w-0 ${
                                            errors.amount ? "q-input-error" : ""
                                        }`}
                                        aria-describedby={
                                            errors.amount ? "expense-amount-error" : undefined
                                        }
                                    />
                                    <CurrencySelect
                                        id="expense-currency"
                                        value={values.currency}
                                        onChange={(code) =>
                                            setValues((v) => ({ ...v, currency: code }))
                                        }
                                        tripCurrency={tripCurrency}
                                        label="Currency of this amount"
                                        hideLabel
                                        compact
                                        className="w-[96px] shrink-0"
                                    />
                                </div>
                                {errors.amount ? (
                                    <p id="expense-amount-error" className="q-form-error mt-1.5">
                                        <CircleAlert
                                            size={15}
                                            strokeWidth={1.75}
                                            className="shrink-0 mt-px"
                                            aria-hidden="true"
                                        />
                                        {errors.amount}
                                    </p>
                                ) : (
                                    <span className="q-hint">
                                        {values.currency === tripCurrency
                                            ? "The full amount paid."
                                            : `The full amount paid, in ${values.currency}. Converted to ${tripCurrency} at that day's rate when you save.`}
                                    </span>
                                )}
                            </div>

                            <div>
                                <label htmlFor="expense-date" className="q-label">
                                    Date
                                </label>
                                <input
                                    id="expense-date"
                                    name="date"
                                    type="date"
                                    value={values.date}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, date: e.target.value }))
                                    }
                                    className={`q-input tabular mt-1.5 ${
                                        errors.date ? "q-input-error" : ""
                                    }`}
                                />
                                {errors.date && (
                                    <p className="q-form-error mt-1.5">
                                        <CircleAlert
                                            size={15}
                                            strokeWidth={1.75}
                                            className="shrink-0 mt-px"
                                            aria-hidden="true"
                                        />
                                        {errors.date}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                                <label htmlFor="expense-payer" className="q-label">
                                    Paid by
                                </label>
                                <select
                                    id="expense-payer"
                                    name="payerUserId"
                                    value={values.payerUserId}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, payerUserId: e.target.value }))
                                    }
                                    className="q-input mt-1.5"
                                >
                                    {roster.map((m) => (
                                        <option key={m.userId} value={m.userId}>
                                            {m.displayName}
                                            {m.userId === viewerUserId ? " (you)" : ""}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor="expense-category" className="q-label">
                                    Category{" "}
                                    <span className="font-normal text-[var(--text-muted)]">
                                        (optional)
                                    </span>
                                </label>
                                <select
                                    id="expense-category"
                                    name="category"
                                    value={values.category}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, category: e.target.value }))
                                    }
                                    className="q-input mt-1.5"
                                >
                                    <option value="">No category</option>
                                    {EXPENSE_CATEGORIES.map((c) => (
                                        <option key={c} value={c}>
                                            {c}
                                        </option>
                                    ))}
                                    {/* An older expense may carry a category this list
                                        does not offer; keep it rather than silently
                                        clearing it on the next save. */}
                                    {values.category &&
                                        !EXPENSE_CATEGORIES.includes(
                                            values.category as (typeof EXPENSE_CATEGORIES)[number],
                                        ) && (
                                            <option value={values.category}>
                                                {values.category}
                                            </option>
                                        )}
                                </select>
                            </div>
                        </div>

                        <fieldset>
                            <legend className="q-label mb-2">Split between</legend>

                            <div className="flex flex-col gap-1.5">
                                {roster.map((m) => {
                                    const checked = values.sharedWith.includes(m.userId);

                                    return (
                                        <label
                                            key={m.userId}
                                            className={`flex items-center gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                                                checked
                                                    ? "border-[var(--primary)] bg-[var(--primary-tint)]"
                                                    : "border-[var(--border-strong)] hover:bg-[var(--sidebar)]"
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleMember(m.userId)}
                                            />
                                            <Avatar
                                                name={m.displayName}
                                                colorIndex={m.colorIndex}
                                                size="sm"
                                                decorative
                                            />
                                            <span className="text-[14px] font-medium min-w-0 truncate">
                                                {m.displayName}
                                                {m.userId === viewerUserId && (
                                                    <span className="text-[var(--text-muted)] font-normal">
                                                        {" "}
                                                        (you)
                                                    </span>
                                                )}
                                            </span>
                                        </label>
                                    );
                                })}
                            </div>

                            <div className="flex items-center justify-between gap-3 mt-2.5">
                                <p className="q-hint !mt-0 tabular">
                                    {shareCount === 0
                                        ? "Pick at least one person."
                                        : unevenSplit
                                          ? `Between ${shareCount} of ${roster.length}. Everyone keeps their current share weight; anyone added starts at 1.`
                                          : `Splits ${shareCount === roster.length ? "evenly" : ""} between ${shareCount} of ${roster.length}.`}
                                </p>
                                <button
                                    type="button"
                                    className="text-[13px] font-medium text-[var(--primary)] hover:underline"
                                    onClick={() =>
                                        setValues((v) => ({
                                            ...v,
                                            sharedWith:
                                                v.sharedWith.length === roster.length
                                                    ? []
                                                    : roster.map((m) => m.userId),
                                        }))
                                    }
                                >
                                    {values.sharedWith.length === roster.length
                                        ? "Clear all"
                                        : "Everyone"}
                                </button>
                            </div>

                            {errors.sharedWith && (
                                <p className="q-form-error mt-1.5">
                                    <CircleAlert
                                        size={15}
                                        strokeWidth={1.75}
                                        className="shrink-0 mt-px"
                                        aria-hidden="true"
                                    />
                                    {errors.sharedWith}
                                </p>
                            )}
                        </fieldset>

                        {state.error && (
                            <p className="q-form-error">
                                <CircleAlert
                                    size={15}
                                    strokeWidth={1.75}
                                    className="shrink-0 mt-px"
                                    aria-hidden="true"
                                />
                                {state.error}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-end gap-3 p-6 pt-5">
                        <button type="button" className="q-btn q-btn-secondary" onClick={onClose}>
                            Cancel
                        </button>
                        <button type="submit" className="q-btn q-btn-primary" disabled={pending}>
                            {pending ? "Saving…" : expense ? "Save changes" : "Add expense"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

function firstName(displayName: string) {
    return displayName.trim().split(/\s+/)[0] || displayName;
}
