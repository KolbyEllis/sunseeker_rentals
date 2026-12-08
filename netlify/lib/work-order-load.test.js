const assert = require("node:assert/strict")
const { saveLoad } = require("../functions/work-orders-load")

function memoryStore() {
    const data = new Map()
    return {
        data,
        async setJSON(key, value) {
            data.set(key, JSON.parse(JSON.stringify(value)))
        },
        async get(key) {
            return data.has(key) ? JSON.parse(JSON.stringify(data.get(key))) : null
        },
        async delete(key) {
            data.delete(key)
        }
    }
}

async function main() {
    const now = new Date("2026-12-08T19:00:00Z")
    const store = memoryStore()
    const admin = { app_metadata: { roles: ["admin"] } }
    const vendor = { app_metadata: { vendor: "Madrid Plumbing" } }

    const denied = await saveLoad(
        vendor,
        {
            uploadId: "abc12345",
            part: 0,
            parts: 1,
            orders: [{ vendor: "Madrid Plumbing", property: "1 Main", workOrder: "1", jobStatus: "Completed", payment: "Paid", date: "Dec 1, 2026", residentName: "Hidden Person" }]
        },
        store,
        now
    )
    assert.equal(denied.statusCode, 403)
    assert.equal(store.data.size, 0)

    const first = await saveLoad(
        admin,
        {
            uploadId: "abc12345",
            part: 0,
            parts: 2,
            orders: [
                {
                    vendor: "Madrid Plumbing",
                    property: "1 Main",
                    workOrder: "1",
                    jobStatus: "Completed",
                    payment: "Paid",
                    date: "Dec 3, 2026",
                    residentName: "Hidden Person",
                    instructions: "Do not store"
                }
            ]
        },
        store,
        now
    )
    assert.equal(first.statusCode, 200)
    assert.equal(first.body.accepted, true)
    assert.equal(store.data.has("current"), false)

    const second = await saveLoad(
        admin,
        {
            uploadId: "abc12345",
            part: 1,
            parts: 2,
            orders: [
                {
                    vendor: "AZ Air Tech",
                    property: "2 Main",
                    workOrder: "2",
                    jobStatus: "Scheduled",
                    payment: "Awaiting payment",
                    date: "Nov 20, 2026"
                }
            ]
        },
        store,
        now
    )
    assert.equal(second.statusCode, 200)
    assert.equal(second.body.saved, true)
    assert.equal(second.body.count, 2)
    const saved = store.data.get("current")
    assert.equal(JSON.stringify(saved).includes("Hidden"), false)
    assert.equal(JSON.stringify(saved).includes("Do not store"), false)
    assert.equal(saved.orders[0].payment, "Paid")
    const overdue = saved.orders.find((order) => order.workOrder === "2")
    assert.equal(overdue.jobStatus, "Overdue")
    assert.equal(overdue.payment, "")
    assert.equal([...store.data.keys()].some((key) => key.startsWith("incoming/")), false)

    const incomplete = memoryStore()
    const missing = await saveLoad(
        admin,
        { uploadId: "abc12345", part: 1, parts: 2, orders: [] },
        incomplete,
        now
    )
    assert.equal(missing.statusCode, 409)
    assert.equal(incomplete.data.has("current"), false)

    console.log("work-order load checks passed")
}

main()
