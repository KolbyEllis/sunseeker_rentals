const assert = require("node:assert/strict")
const { accessFor } = require("./work-order-access")

const orders = [
    {
        vendor: "North Plumbing",
        property: "1 Private Lane",
        workOrder: "WO-1",
        jobStatus: "Completed",
        payment: "Paid",
        date: "Jan 1, 2026",
        residentName: "must not leak"
    },
    {
        vendor: "South Electric",
        property: "2 Private Lane",
        workOrder: "WO-2",
        jobStatus: "Overdue",
        payment: "Awaiting payment",
        date: "Jan 2, 2026"
    }
]

const admin = accessFor({ app_metadata: { roles: ["admin"], vendor: "North Plumbing" } }, orders)
assert.equal(admin.role, "admin")
assert.equal(admin.orders.length, 2)
assert.equal(admin.orders[0].residentName, undefined)
assert.equal(admin.orders[1].payment, "")

const vendor = accessFor({ app_metadata: { vendor: "North Plumbing" } }, orders)
assert.equal(vendor.role, "vendor")
assert.deepEqual(
    vendor.orders.map((order) => order.workOrder),
    ["WO-1"]
)

const other = accessFor({ app_metadata: { vendor: "South Electric" } }, orders)
assert.deepEqual(
    other.orders.map((order) => order.vendor),
    ["South Electric"]
)

const cased = accessFor({ app_metadata: { vendor: "north plumbing" } }, orders)
assert.deepEqual(
    cased.orders.map((order) => order.workOrder),
    ["WO-1"]
)

const scheduled = accessFor(
    { app_metadata: { roles: ["admin"] } },
    [
        {
            vendor: "North Plumbing",
            property: "3 Private Lane",
            workOrder: "WO-3",
            jobStatus: "Scheduled",
            payment: "Awaiting payment",
            date: "Dec 1, 2026",
            residentName: "must not leak",
            instructions: "must not leak"
        }
    ]
)
assert.equal(scheduled.orders[0].jobStatus, "Overdue")
assert.equal(scheduled.orders[0].payment, "")
assert.equal(scheduled.orders[0].residentName, undefined)
assert.equal(JSON.stringify(scheduled).includes("must not leak"), false)

const unlinked = accessFor({ email: "person@example.com" }, orders)
assert.equal(unlinked.unlinked, true)
assert.deepEqual(unlinked.orders, [])

const stranger = accessFor({ app_metadata: { roles: ["editor"] } }, orders)
assert.deepEqual(stranger.orders, [])

console.log("work-order access checks passed")
