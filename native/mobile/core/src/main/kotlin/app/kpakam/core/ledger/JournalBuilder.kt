package app.kpakam.core.ledger

import app.kpakam.core.common.Outcome
import app.kpakam.core.common.flatMap
import app.kpakam.core.common.map
import app.kpakam.core.draft.Draft
import app.kpakam.core.draft.DraftKind
import app.kpakam.core.ids.CustomerId
import app.kpakam.core.ids.Ulid
import app.kpakam.core.money.Kobo
import app.kpakam.core.time.LagosTime
import java.math.BigDecimal
import java.time.Instant

/** A planned journal: its kind and its lines. */
private typealias Plan = Pair<JournalKind, List<JournalLine>>

/** Everything needed to turn one validated draft into a journal. */
public data class JournalRequest(
    val draft: Draft,
    val customerId: CustomerId?,
    val id: Ulid,
    val idempotencyKey: String,
    val occurredAt: Instant,
    val source: JournalSource,
)

/** Builds journals from drafts, exactly as the table in `ledger.md` says. */
public object JournalBuilder {
    /** The longest description the contract allows. */
    public const val MAX_DESCRIPTION: Int = 120

    /**
     * Builds the journal for [request].
     *
     * Fails with [LedgerError.AmountTooSmall], [LedgerError.PaidExceedsTotal],
     * [LedgerError.CustomerRequired], or (for a bug) [LedgerError.InvariantViolated].
     */
    public fun build(request: JournalRequest): Outcome<Journal, LedgerError> =
        plan(request.draft, request.customerId).flatMap { (kind, lines) ->
            Invariants.check(lines).map { toJournal(request, kind, lines) }
        }

    private fun toJournal(request: JournalRequest, kind: JournalKind, lines: List<JournalLine>): Journal =
        Journal(
            id = request.id,
            idempotencyKey = request.idempotencyKey,
            occurredAt = LagosTime.occurredAt(request.occurredAt),
            day = LagosTime.dayOf(request.occurredAt),
            kind = kind,
            description = describe(request.draft, kind),
            customerId = request.customerId,
            lines = lines,
            reverses = null,
            source = request.source,
        )

    private fun plan(draft: Draft, customer: CustomerId?): Outcome<Plan, LedgerError> {
        val total = Kobo.fromNaira(draft.totalNaira)
        if (total.isZero || total.value < 0) return Outcome.Err(LedgerError.AmountTooSmall)
        return when (draft.kind) {
            DraftKind.SALE -> Outcome.Ok(JournalKind.SALE to saleLines(total))
            DraftKind.EXPENSE ->
                Outcome.Ok(
                    JournalKind.EXPENSE to
                        listOf(JournalLine(Account.Expenses, total), JournalLine(Account.Cash, -total)),
                )
            DraftKind.REPAYMENT ->
                if (customer == null) {
                    Outcome.Err(LedgerError.CustomerRequired)
                } else {
                    val receivable = Account.Receivable(customer)
                    Outcome.Ok(
                        JournalKind.REPAYMENT to
                            listOf(JournalLine(Account.Cash, total), JournalLine(receivable, -total)),
                    )
                }
            DraftKind.CREDIT_SALE -> planCreditSale(total, Kobo.fromNaira(draft.paidNaira ?: 0.0), customer)
        }
    }

    private fun planCreditSale(
        total: Kobo,
        paid: Kobo,
        customer: CustomerId?,
    ): Outcome<Plan, LedgerError> {
        if (paid.value < 0) return Outcome.Err(LedgerError.AmountTooSmall)
        if (paid > total) return Outcome.Err(LedgerError.PaidExceedsTotal)
        if (paid == total) return Outcome.Ok(JournalKind.SALE to saleLines(total))
        if (customer == null) return Outcome.Err(LedgerError.CustomerRequired)
        val receivable = Account.Receivable(customer)
        val lines =
            if (paid.isZero) {
                listOf(JournalLine(receivable, total), JournalLine(Account.Sales, -total))
            } else {
                listOf(
                    JournalLine(Account.Cash, paid),
                    JournalLine(receivable, total - paid),
                    JournalLine(Account.Sales, -total),
                )
            }
        return Outcome.Ok(JournalKind.CREDIT_SALE to lines)
    }

    private fun saleLines(total: Kobo) = listOf(JournalLine(Account.Cash, total), JournalLine(Account.Sales, -total))

    /**
     * Returns the description (ledger.md "Description"): the goods as people say them
     * ("3 bags of rice"), or the label of the journal [kind] when there are none.
     * Trimmed to 120 characters.
     */
    public fun describe(draft: Draft, kind: JournalKind): String =
        (describeGoods(draft) ?: kind.label).take(MAX_DESCRIPTION)

    /**
     * The goods phrase, or `null` when there is nothing to say: `[quantity] unit of item`
     * with the unit singular for 1 (or no quantity) and plural otherwise, or `quantity item`
     * without a unit (just `item` for 1).
     */
    public fun describeGoods(draft: Draft): String? {
        val unit = draft.unit?.trim()?.ifEmpty { null }
        val item = draft.item?.trim()?.ifEmpty { null }
        val quantity = draft.quantity
        val count = quantity?.let(::formatQuantity)
        if (unit != null) return withUnit(count, quantity, unit, item)
        // "crate of egg" as the item, with no unit: the first word is the unit.
        val measured = if (item == null || quantity == null) null else Regex("^([A-Za-z]+)\\s+of\\s+(.+)$").find(item)
        if (measured != null) return withUnit(count, quantity, measured.groupValues[1], measured.groupValues[2])
        return when {
            item == null -> count
            count == null || quantity == 1.0 -> item
            else -> "$count $item"
        }
    }

    private fun withUnit(count: String?, quantity: Double?, unit: String, item: String?): String {
        val unitWord = if (quantity == null || quantity == 1.0) singularUnit(unit) else pluralUnit(unit)
        val tail =
            when {
                item == null -> ""
                item.lowercase().startsWith("of ") -> " $item"
                else -> " of $item"
            }
        return listOfNotNull(count, unitWord).joinToString(" ") + tail
    }

    private val invariantUnits = setOf("kg", "g", "mg", "l", "ml", "cl", "paint", "derica", "mudu", "dozen")

    private fun pluralUnit(unit: String): String {
        val lower = unit.lowercase()
        return when {
            lower in invariantUnits || lower.endsWith("s") -> unit
            Regex("(x|z|ch|sh)$").containsMatchIn(lower) -> unit + "es"
            Regex("[^aeiou]y$").containsMatchIn(lower) -> unit.dropLast(1) + "ies"
            else -> unit + "s"
        }
    }

    private fun singularUnit(unit: String): String {
        val lower = unit.lowercase()
        return when {
            lower in invariantUnits -> unit
            lower.endsWith("ies") -> unit.dropLast("ies".length) + "y"
            Regex("(x|z|ch|sh)es$").containsMatchIn(lower) -> unit.dropLast(2)
            lower.endsWith("s") && !lower.endsWith("ss") -> unit.dropLast(1)
            else -> unit
        }
    }

    /** Formats a quantity without trailing zeros: `3`, `2.5`. */
    public fun formatQuantity(quantity: Double): String =
        BigDecimal.valueOf(quantity).stripTrailingZeros().toPlainString()
}
