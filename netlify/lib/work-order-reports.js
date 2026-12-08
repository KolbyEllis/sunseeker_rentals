const { tablesFromFile } = require("./work-order-sheet")
const { coerceDate, formatDay, isRecentDay, parseDay, presentOrder } = require("./work-order-rows")

function normalizeHeader(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
}

function forbiddenHeader(name) {
    return /resident|e-?mail|phone|mobile|instruction|created by|assigned user|tenant|occupant|description|notes/.test(name)
}

function fieldFor(name) {
    if (!name || forbiddenHeader(name)) return ""
    if (/paid date|payment date/.test(name)) return "paidDate"
    if (name === "paid" || name === "paid amount" || name === "amount paid") return "paid"
    if (name === "unpaid" || name === "unpaid amount" || name === "amount unpaid") return "unpaid"
    if (/status/.test(name)) return "status"
    if (/^(vendor|vendor name|vendor company|payee|payee name)$/.test(name)) return "vendor"
    if (/^unit( name| address)?$/.test(name)) return "unit"
    if (/^property( name| address)?$/.test(name)) return "property"
    if (/^work order( number|#| no\.?| num)?$/.test(name) || name === "wo number" || name === "wo #") return "workOrder"
    if (/work completed|completed on|date completed/.test(name)) return "completedOn"
    if (/scheduled start|scheduled on|scheduled date/.test(name)) return "scheduledOn"
    if (/created at|created on|date created|^created$|work order date/.test(name)) return "createdOn"
    return ""
}

function headerMap(headers) {
    const map = {}
    headers.forEach((header, index) => {
        const field = fieldFor(normalizeHeader(header))
        if (field && map[field] == null) map[field] = index
    })
    return map
}

function matrixKind(headers) {
    const fields = new Set(Object.keys(headerMap(headers)))
    if (fields.size < 2) return ""
    if (fields.has("paid") || fields.has("unpaid") || fields.has("paidDate")) return "bills"
    if (fields.has("status") || fields.has("workOrder")) return "workOrders"
    return ""
}

function headerRowIndex(matrix) {
    const limit = Math.min(matrix.length, 8)
    for (let index = 0; index < limit; index += 1) {
        if (matrixKind(matrix[index])) return index
    }
    return 0
}

function cell(line, index) {
    if (index == null || !line) return ""
    return String(line[index] == null ? "" : line[index]).trim()
}

function recordsFromMatrix(matrix) {
    if (!matrix || !matrix.length) return []
    const headerIndex = headerRowIndex(matrix)
    const map = headerMap(matrix[headerIndex])
    const records = []
    matrix.slice(headerIndex + 1).forEach((line) => {
        if (!line || !line.some((value) => String(value || "").trim())) return
        const record = {
            vendor: cell(line, map.vendor),
            property: cell(line, map.property),
            unit: cell(line, map.unit),
            workOrder: cell(line, map.workOrder),
            status: cell(line, map.status),
            paid: cell(line, map.paid),
            unpaid: cell(line, map.unpaid),
            paidDate: coerceDate(cell(line, map.paidDate)),
            completedOn: coerceDate(cell(line, map.completedOn)),
            scheduledOn: coerceDate(cell(line, map.scheduledOn)),
            createdOn: coerceDate(cell(line, map.createdOn))
        }
        if (Object.values(record).some(Boolean)) records.push(record)
    })
    return records
}

function normalizeNumber(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/^wo[-\s#]*/, "")
}

function money(value) {
    const text = String(value || "").trim()
    if (!text || text === "-") return 0
    const negative = /^\(.*\)$/.test(text)
    const amount = Number(text.replace(/[$,\s()]/g, ""))
    if (!Number.isFinite(amount)) return 0
    return negative ? -amount : amount
}

function propertyOf(record) {
    const property = String(record.property || "").trim()
    const unit = String(record.unit || "").trim()
    if (property && unit && !property.includes(unit)) return `${property}, ${unit}`
    return property || unit
}

function jobDate(record) {
    return record.completedOn || record.scheduledOn || record.createdOn || ""
}

function buildWorkOrders(workRecords, billRecords, now = new Date()) {
    const bills = new Map()
    ;(billRecords || []).forEach((record) => {
        const number = normalizeNumber(record.workOrder)
        if (!number) return
        const group = bills.get(number) || []
        group.push(record)
        bills.set(number, group)
    })

    const byNumber = new Map()
    ;(workRecords || []).forEach((record) => {
        const number = normalizeNumber(record.workOrder)
        if (!number) return
        const iso = jobDate(record)
        if (iso && !isRecentDay(iso, now)) return
        const matched = bills.get(number) || []
        const unpaid = matched.reduce((sum, bill) => sum + money(bill.unpaid), 0)
        const paid = matched.reduce((sum, bill) => sum + money(bill.paid), 0)
        const paidDates = matched.map((bill) => bill.paidDate).filter(Boolean).sort()
        let payment = ""
        if (unpaid > 0) payment = "Awaiting payment"
        else if (paid > 0 || paidDates.length) payment = "Paid"
        const date = payment === "Paid" && paidDates.length ? paidDates[paidDates.length - 1] : iso
        byNumber.set(number, presentOrder({
            vendor: record.vendor,
            property: propertyOf(record),
            workOrder: String(record.workOrder || "").trim(),
            jobStatus: record.status,
            payment,
            date: date ? formatDay(date) : ""
        }))
    })

    return [...byNumber.values()].sort((left, right) => {
        const leftDay = parseDay(left.date)
        const rightDay = parseDay(right.date)
        if (leftDay !== rightDay) {
            if (!leftDay) return 1
            if (!rightDay) return -1
            return rightDay < leftDay ? -1 : 1
        }
        return String(left.workOrder).localeCompare(String(right.workOrder))
    })
}

function ordersFromFiles(files, now = new Date()) {
    const workRecords = []
    const billRecords = []
    let sawWorkOrders = false
    ;(files || []).forEach((file) => {
        const tables = tablesFromFile(file.content, file.filename)
        tables.forEach((matrix) => {
            if (!matrix.length) return
            const kind = matrixKind(matrix[headerRowIndex(matrix)])
            const records = recordsFromMatrix(matrix)
            if (kind === "bills") billRecords.push(...records)
            else if (kind === "workOrders") {
                sawWorkOrders = true
                workRecords.push(...records)
            }
        })
    })
    if (!sawWorkOrders) {
        throw new Error("The Work Order report was not recognized. It needs a work order number and a status column.")
    }
    return buildWorkOrders(workRecords, billRecords, now)
}

module.exports = {
    buildWorkOrders,
    ordersFromFiles
}
