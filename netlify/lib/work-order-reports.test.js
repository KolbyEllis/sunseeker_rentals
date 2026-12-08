const assert = require("node:assert/strict")
const zlib = require("node:zlib")
const { ordersFromFiles } = require("./work-order-files")
const { ordersFromTexts } = require("./work-order-browser")
const { loadStoredOrders } = require("../functions/work-orders")

const now = new Date("2026-12-07T19:00:00Z")

const workOrderCsv = [
    "SunSeeker vendor work orders",
    "Work Order Number,Vendor,Property,Unit,Status,Created At,Primary Resident,Primary Resident Email,Primary Resident Phone Number,Instructions",
    "19608-1,Madrid Plumbing,\"1621 E Ash Ave, Unit 2\",,Completed,2026-12-01,Hidden Person,hidden@example.com,555-010-0199,Do not store this",
    "19624-1,AZ Air Tech,100 Example Rd,,Scheduled,2026-11-20,Other Person,other@example.com,555-010-0101,secret instructions",
    "19600-1,Madrid Plumbing,10 Sample St,,Completed,2026-12-02,Hidden Person,hidden@example.com,555-010-0199,Do not store this",
    "19500-1,Old Vendor,1 Old Rd,,Completed,2026-10-07,Hidden Person,hidden@example.com,555-010-0199,Do not store this",
    ",Owner Draw,9 Owner Rd,,Completed,2026-12-01,Hidden Person,hidden@example.com,555-010-0199,Do not store this"
].join("\n")

const billCsv = [
    "Work Order,Payee Name,Property,Paid,Unpaid,Paid Date,Primary Resident",
    "19608-1,Madrid Plumbing,1621 E Ash Ave,150.00,0,2026-12-03,Hidden Person",
    "19624-1,AZ Air Tech,100 Example Rd,80.00,0,,Hidden Person",
    "19600-1,Madrid Plumbing,10 Sample St,0,40.00,,Hidden Person",
    "19600-1,Madrid Plumbing,10 Sample St,10.00,5.00,,Hidden Person",
    ",Owner Draw,9 Owner Rd,500.00,0,2026-12-01,Hidden Person"
].join("\n")

function crc32(buffer) {
    let crc = ~0
    for (const byte of buffer) {
        crc ^= byte
        for (let bit = 0; bit < 8; bit += 1) {
            crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
        }
    }
    return ~crc >>> 0
}

function zipFiles(files) {
    const locals = []
    const centrals = []
    let offset = 0
    files.forEach((file) => {
        const name = Buffer.from(file.name)
        const compressed = zlib.deflateRawSync(file.data)
        const crc = crc32(file.data)
        const local = Buffer.alloc(30 + name.length + compressed.length)
        local.writeUInt32LE(0x04034b50, 0)
        local.writeUInt16LE(20, 4)
        local.writeUInt16LE(8, 8)
        local.writeUInt32LE(crc, 14)
        local.writeUInt32LE(compressed.length, 18)
        local.writeUInt32LE(file.data.length, 22)
        local.writeUInt16LE(name.length, 26)
        name.copy(local, 30)
        compressed.copy(local, 30 + name.length)
        locals.push(local)

        const central = Buffer.alloc(46 + name.length)
        central.writeUInt32LE(0x02014b50, 0)
        central.writeUInt16LE(20, 4)
        central.writeUInt16LE(20, 6)
        central.writeUInt16LE(8, 10)
        central.writeUInt32LE(crc, 16)
        central.writeUInt32LE(compressed.length, 20)
        central.writeUInt32LE(file.data.length, 24)
        central.writeUInt16LE(name.length, 28)
        central.writeUInt32LE(offset, 42)
        name.copy(central, 46)
        centrals.push(central)
        offset += local.length
    })

    const centralDirectory = Buffer.concat(centrals)
    const eocd = Buffer.alloc(22)
    eocd.writeUInt32LE(0x06054b50, 0)
    eocd.writeUInt16LE(files.length, 8)
    eocd.writeUInt16LE(files.length, 10)
    eocd.writeUInt32LE(centralDirectory.length, 12)
    eocd.writeUInt32LE(offset, 16)
    return Buffer.concat([...locals, centralDirectory, eocd])
}

function excelSerial(iso) {
    const [year, month, day] = iso.split("-").map(Number)
    return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000)
}

function xmlEscape(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
}

function sheetXml(rows, strings, numericColumns = new Set()) {
    const body = rows
        .map((row, rowIndex) => {
            const cells = row
                .map((value, columnIndex) => {
                    const ref = `${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`
                    if (rowIndex > 0 && numericColumns.has(columnIndex)) {
                        return `<c r="${ref}"><v>${value}</v></c>`
                    }
                    const index = strings.indexOf(String(value))
                    return `<c r="${ref}" t="s"><v>${index}</v></c>`
                })
                .join("")
            return `<row r="${rowIndex + 1}">${cells}</row>`
        })
        .join("")
    return `<?xml version="1.0"?><worksheet><sheetData>${body}</sheetData></worksheet>`
}

function workbook(rows, numericColumns = new Set()) {
    const strings = []
    rows.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
            if (rowIndex > 0 && numericColumns.has(columnIndex)) return
            const text = String(value)
            if (!strings.includes(text)) strings.push(text)
        })
    })
    const shared = `<?xml version="1.0"?><sst>${strings.map((value) => `<si><t>${xmlEscape(value)}</t></si>`).join("")}</sst>`
    const sheet = sheetXml(rows, strings, numericColumns)
    const files = [
        ["[Content_Types].xml", `<?xml version="1.0"?><Types></Types>`],
        ["_rels/.rels", `<?xml version="1.0"?><Relationships></Relationships>`],
        [
            "xl/workbook.xml",
            `<?xml version="1.0"?><workbook><sheets><sheet name="Work Order" sheetId="1" r:id="rId1"/></sheets></workbook>`
        ],
        [
            "xl/_rels/workbook.xml.rels",
            `<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`
        ],
        ["xl/sharedStrings.xml", shared],
        ["xl/worksheets/sheet1.xml", sheet]
    ]
    return zipFiles(files.map(([name, data]) => ({ name, data: Buffer.from(data) })))
}

async function main() {
    const orders = ordersFromFiles(
        [
            { filename: "work-order.csv", content: workOrderCsv },
            { filename: "bill-detail.csv", content: billCsv }
        ],
        now
    )
    const packed = JSON.stringify(orders)
    assert.equal(packed.includes("Hidden"), false)
    assert.equal(packed.includes("hidden@example.com"), false)
    assert.equal(packed.includes("other@example.com"), false)
    assert.equal(packed.includes("555-010"), false)
    assert.equal(packed.includes("Do not store"), false)
    assert.equal(packed.includes("secret instructions"), false)
    assert.equal(packed.includes("Owner Draw"), false)
    assert.equal(packed.includes("19500-1"), false)

    const fromText = ordersFromTexts(workOrderCsv, billCsv, now)
    assert.deepEqual(fromText, orders)

    const paid = orders.find((order) => order.workOrder === "19608-1")
    assert.deepEqual(paid, {
        vendor: "Madrid Plumbing",
        property: "1621 E Ash Ave, Unit 2",
        workOrder: "19608-1",
        jobStatus: "Completed",
        payment: "Paid",
        date: "Dec 3, 2026"
    })

    const overdue = orders.find((order) => order.workOrder === "19624-1")
    assert.equal(overdue.jobStatus, "Overdue")
    assert.equal(overdue.payment, "")
    assert.equal(overdue.date, "Nov 20, 2026")

    const waiting = orders.find((order) => order.workOrder === "19600-1")
    assert.equal(waiting.jobStatus, "Completed")
    assert.equal(waiting.payment, "Awaiting payment")
    assert.equal(orders.length, 3)

    const serial = excelSerial("2026-12-01")
    const xlsx = workbook(
        [
            ["Work Order Number", "Vendor", "Property", "Status", "Instructions", "Created At"],
            ["19611-1", "Madrid Plumbing", "1621 E Ash Ave", "Completed", "Do not store this", String(serial)]
        ],
        new Set([5])
    )
    const fromExcel = ordersFromFiles([{ filename: "work-order.xlsx", content: xlsx }], now)
    assert.equal(fromExcel.length, 1)
    assert.equal(fromExcel[0].payment, "")
    assert.equal(fromExcel[0].jobStatus, "Completed")
    assert.equal(fromExcel[0].date, "Dec 1, 2026")
    assert.equal(JSON.stringify(fromExcel).includes("Do not store"), false)

    assert.throws(
        () => ordersFromFiles([{ filename: "report.xls", content: Buffer.from("not a workbook") }], now),
        /CSV or \.xlsx/
    )

    const stored = await loadStoredOrders(now)
    assert.deepEqual(stored, [])

    console.log("work-order report checks passed")
}

main()
