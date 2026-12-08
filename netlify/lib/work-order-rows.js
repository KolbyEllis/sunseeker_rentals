/**
 * Sanitized work-order rows. The only fields that may leave this module are
 * vendor, property, work order number, job status, payment, and date.
 */

const STORE_NAME = "vendor-work-orders"
const STORE_KEY = "current"
const WINDOW_DAYS = 60

const OPEN_STATUSES = new Set([
    "new",
    "new by appfolio",
    "estimate requested",
    "estimated",
    "scheduled",
    "waiting",
    "assigned",
    "assigned by appfolio",
    "in progress",
    "overdue"
])

const DONE_STATUSES = new Set([
    "completed",
    "completed no need to bill",
    "work done",
    "work completed",
    "ready to bill"
])

const MONTHS = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    may: 5,
    jun: 6,
    jul: 7,
    aug: 8,
    sep: 9,
    oct: 10,
    nov: 11,
    dec: 12
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function canonicalStatus(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
}

function looksLikePhone(value) {
    const text = String(value || "").trim()
    if (!text || /[a-z]/i.test(text)) return false
    const digits = text.replace(/\D/g, "")
    return digits.length >= 10 && digits.length <= 15
}

function cleanLabel(value) {
    const text = String(value || "").trim()
    if (!text || text.includes("@") || looksLikePhone(text)) return ""
    return text
}

function parseDay(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, "0")
        const day = String(value.getDate()).padStart(2, "0")
        return `${value.getFullYear()}-${month}-${day}`
    }

    const text = String(value || "").trim()
    if (!text) return ""

    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (match) return `${match[1]}-${match[2]}-${match[3]}`

    match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
    if (match) {
        return `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`
    }

    match = text.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/)
    if (match) {
        const month = MONTHS[match[1].slice(0, 3).toLowerCase()]
        if (month) {
            return `${match[3]}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`
        }
    }

    return ""
}

function excelSerialToIso(serial) {
    const whole = Math.floor(Number(serial))
    const utc = Date.UTC(1899, 11, 30) + whole * 86400000
    return new Date(utc).toISOString().slice(0, 10)
}

function coerceDate(value) {
    const text = String(value || "").trim()
    if (!text) return ""
    if (/^\d+(\.\d+)?$/.test(text)) {
        const serial = Number(text)
        if (serial >= 20000 && serial <= 80000) return excelSerialToIso(serial)
        return ""
    }
    return parseDay(text)
}

function formatDay(value) {
    const iso = parseDay(value) || (/^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? String(value) : "")
    if (!iso) return String(value || "").trim()
    const month = MONTH_NAMES[Number(iso.slice(5, 7)) - 1]
    if (!month) return iso
    return `${month} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`
}

function phoenixToday(now) {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Phoenix",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(now)
}

function addDays(iso, days) {
    const [year, month, day] = iso.split("-").map(Number)
    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function isRecentDay(iso, now) {
    if (!iso) return true
    const today = phoenixToday(now instanceof Date ? now : new Date())
    return iso >= addDays(today, -WINDOW_DAYS)
}

function presentOrder(order) {
    const source = order || {}
    const status = canonicalStatus(source.jobStatus)
    const open = OPEN_STATUSES.has(status)
    const done = DONE_STATUSES.has(status)
    const paymentRaw = String(source.payment || "").trim()
    let payment = ""
    if (!open && paymentRaw === "Paid") payment = "Paid"
    if (done && paymentRaw === "Awaiting payment") payment = "Awaiting payment"

    const date = formatDay(source.date)
    return {
        vendor: cleanLabel(source.vendor),
        property: cleanLabel(source.property),
        workOrder: String(source.workOrder || "").trim(),
        jobStatus: open ? "Overdue" : String(source.jobStatus || "").trim(),
        payment,
        date: date.includes("@") ? "" : date
    }
}

function recentOrders(orders, now = new Date()) {
    const list = Array.isArray(orders) ? orders : []
    return list.filter((order) => isRecentDay(parseDay(order && order.date), now))
}

module.exports = {
    DONE_STATUSES,
    OPEN_STATUSES,
    STORE_KEY,
    STORE_NAME,
    WINDOW_DAYS,
    coerceDate,
    formatDay,
    isRecentDay,
    parseDay,
    presentOrder,
    recentOrders
}
