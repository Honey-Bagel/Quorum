"use client";

/**
 * Expenses — what the group paid together, and how each thing divides.
 *
 * Ported from mockups/expenses.html: a table that becomes stacked cards on a
 * phone, filter pills, and a detail panel that writes the split. The comp's
 * weight stepper is deliberately not built yet — see `SplitEditor` below.
 *
 * Invariant 3: not one figure on this screen is divided here. Every share
 * arrives from the server already costed by `splitCents`, which is the same
 * function the settle-up screen reads. The only arithmetic in this file is
 * adding shares up for a caption.
 *
 * Invariant 6: inclusion is never carried by colour. The selected row has a
 * left bar *and* `aria-selected`; an excluded member has the word "Excluded"
 * and a switch whose state is in `aria-checked`, not in its fill.
 */

import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
    Bed,
    CalendarCheck,
    Car,
    CircleAlert,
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
import {
    deleteExpense,
    saveExpense,
    toggleExpenseShare,
    type DeleteExpenseState,
    type ExpenseFormState,
} from "@/app/trips/[tripId]/expenses/actions";
import { EXPENSE_CATEGORIES, categoryIconName } from "@/lib/expense-categories";
import { centsToDollarInput } from "@/lib/money";
import { money } from "@/lib/format";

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
    amountCents: number;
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
}: {
    tripId: string;
    expenses: ExpenseView[];
    roster: ExpenseMemberView[];
    viewerUserId: string;
    totalCents: number;
    categories: string[];
    /** Today at the destination, "2026-10-26" — the new-expense default. */
    todayValue: string;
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
    }>({ open: false, expense: null, key: 0 });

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
                            : `${money(totalCents)} logged across ${expenses.length} ${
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
}: {
    expenses: ExpenseView[];
    selectedId: string | null;
    onSelect: (id: string) => void;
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
                                            {money(e.amountCents)}
                                        </span>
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
                                    <span className="text-[15px] font-semibold tabular shrink-0">
                                        {money(e.amountCents)}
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
}: {
    tripId: string;
    expense: ExpenseView;
    memberCount: number;
    viewerUserId: string;
    onClose: () => void;
    onEdit: () => void;
}) {
    const titleId = useId();

    // Equal splits state one figure; an uneven one would be a lie as a single
    // number, so it names the range instead. Week 7 makes uneven splits
    // reachable; the sentence is already correct for them.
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

                <p className="q-stat-figure mt-5 tabular">{money(expense.amountCents)}</p>
                <p className="q-caption mt-1">Total{expense.category ? ` · ${expense.category}` : ""}</p>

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
                        {money(expense.amountCents)}
                    </span>
                </div>

                <h3 className="q-stat-label mt-7 mb-3">Split between</h3>
                <SplitEditor tripId={tripId} expense={expense} viewerUserId={viewerUserId} />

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
                                      ? `${money(lowest)} each`
                                      : `${money(lowest)}–${money(highest)} each`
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
 * Include or exclude each member.
 *
 * The comp draws a ± weight stepper beside every name. Weights are week 7's
 * rebalancing dial, and the column it writes — `expense_shares.weight` — is
 * already here holding 1 for everyone, which is exactly an equal split. What
 * this ships is the half that is meaningful without the dial: whether someone
 * is on the expense at all, which is the presence or absence of their row.
 *
 * Each toggle is its own form so one member's pending write does not disable
 * the rest of the list.
 */
function SplitEditor({
    tripId,
    expense,
    viewerUserId,
}: {
    tripId: string;
    expense: ExpenseView;
    viewerUserId: string;
}) {
    return (
        <>
            <ul className="space-y-2.5">
                {expense.shares.map((s) => (
                    <li key={s.userId} className="flex items-center gap-3">
                        <Avatar
                            name={s.displayName}
                            colorIndex={s.colorIndex}
                            size="md"
                            decorative
                        />
                        <span className="text-[14px] font-medium flex-1 min-w-0 truncate">
                            {s.displayName}
                            {s.userId === viewerUserId && (
                                <span className="text-[var(--text-muted)] font-normal"> (you)</span>
                            )}
                        </span>
                        <span className="text-[14px] font-semibold tabular text-right">
                            {money(s.shareCents)}
                        </span>
                        <ShareToggle
                            tripId={tripId}
                            expenseId={expense.id}
                            userId={s.userId}
                            name={s.displayName}
                            included
                        />
                    </li>
                ))}
            </ul>

            {expense.excluded.length > 0 && (
                <ul className="space-y-2.5 mt-3.5 pt-3.5 border-t border-[var(--border)]">
                    {expense.excluded.map((m) => (
                        <li key={m.userId} className="flex items-center gap-3">
                            <Avatar
                                name={m.displayName}
                                colorIndex={m.colorIndex}
                                size="md"
                                decorative
                            />
                            <span className="text-[14px] flex-1 min-w-0 truncate text-[var(--text-muted)]">
                                {m.displayName}
                                {m.userId === viewerUserId && " (you)"}
                            </span>
                            <span className="q-tag q-tag-neutral">Excluded</span>
                            <ShareToggle
                                tripId={tripId}
                                expenseId={expense.id}
                                userId={m.userId}
                                name={m.displayName}
                                included={false}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
}

function ShareToggle({
    tripId,
    expenseId,
    userId,
    name,
    included,
}: {
    tripId: string;
    expenseId: string;
    userId: string;
    name: string;
    included: boolean;
}) {
    const action = toggleExpenseShare.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_MUTATION);

    return (
        <form action={formAction} className="shrink-0 flex items-center gap-2">
            <input type="hidden" name="expenseId" value={expenseId} />
            <input type="hidden" name="userId" value={userId} />
            <input type="hidden" name="include" value={String(!included)} />

            {state.error && (
                <span className="q-form-error !mt-0 text-[12px] max-w-[140px]">
                    {state.error}
                </span>
            )}

            <button
                type="submit"
                role="switch"
                aria-checked={included}
                disabled={pending}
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
        </form>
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
    useEffect(() => {
        if (state.ok) onDeleted();
    }, [state.ok, onDeleted]);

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
    /** Dollars as typed; converted to cents once, server-side. */
    amount: string;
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
    onClose,
}: {
    tripId: string;
    expense: ExpenseView | null;
    roster: ExpenseMemberView[];
    viewerUserId: string;
    todayValue: string;
    onClose: () => void;
}) {
    const action = saveExpense.bind(null, tripId);
    const [state, formAction, pending] = useActionState(action, EMPTY_SAVE);

    const [values, setValues] = useState<Draft>(() => ({
        description: expense?.description ?? "",
        // A new expense defaults to the viewer paying and everyone sharing —
        // the overwhelmingly common case, and both are one click to change.
        payerUserId: expense?.payer.userId ?? viewerUserId,
        amount: expense ? centsToDollarInput(expense.amountCents) : "",
        category: expense?.category ?? "",
        date: expense?.dateValue ?? todayValue,
        sharedWith: expense
            ? expense.shares.map((s) => s.userId)
            : roster.map((m) => m.userId),
    }));

    const dialogRef = useRef<HTMLDivElement>(null);
    const lastFocused = useRef<HTMLElement | null>(null);
    const titleId = useId();

    useEffect(() => {
        if (state.ok) onClose();
    }, [state.ok, onClose]);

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
                                <input
                                    id="expense-amount"
                                    name="amount"
                                    inputMode="decimal"
                                    placeholder="318.40"
                                    value={values.amount}
                                    onChange={(e) =>
                                        setValues((v) => ({ ...v, amount: e.target.value }))
                                    }
                                    className={`q-input tabular mt-1.5 ${
                                        errors.amount ? "q-input-error" : ""
                                    }`}
                                    aria-describedby={
                                        errors.amount ? "expense-amount-error" : undefined
                                    }
                                />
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
                                    <span className="q-hint">In dollars. The full amount paid.</span>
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
