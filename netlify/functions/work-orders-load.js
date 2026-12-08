const { isAdmin } = require("../lib/work-order-access")
const { STORE_KEY, STORE_NAME, presentOrder, recentOrders } = require("../lib/work-order-rows")

const MAX_PARTS = 40
const MAX_ORDERS = 2000

function json(statusCode, body) {
    return {
        statusCode,
        headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store"
        },
        body: JSON.stringify(body)
    }
}

function bearerToken(headers) {
    const header = (headers && (headers.authorization || headers.Authorization)) || ""
    if (!header.startsWith("Bearer ")) return ""
    return header.slice("Bearer ".length).trim()
}

function identityBase() {
    return process.env.URL || process.env.DEPLOY_PRIME_URL || ""
}

function blobsUnconfigured(error) {
    return Boolean(
        error &&
            (error.name === "MissingBlobsEnvironmentError" ||
                /not been configured to use Netlify Blobs/i.test(String(error.message || "")))
    )
}

function uploadIdOf(value) {
    const id = String(value || "")
    return /^[a-zA-Z0-9-]{8,64}$/.test(id) ? id : ""
}

function partKey(uploadId, part) {
    return `incoming/${uploadId}/${part}`
}

async function saveLoad(user, payload, store, now = new Date()) {
    if (!isAdmin(user)) {
        return { statusCode: 403, body: { error: "Admin sign-in required" } }
    }

    const uploadId = uploadIdOf(payload && payload.uploadId)
    const part = Number(payload && payload.part)
    const parts = Number(payload && payload.parts)
    const orders = payload && payload.orders
    const valid =
        uploadId &&
        Number.isInteger(part) &&
        Number.isInteger(parts) &&
        parts >= 1 &&
        parts <= MAX_PARTS &&
        part >= 0 &&
        part < parts &&
        Array.isArray(orders) &&
        orders.length <= MAX_ORDERS
    if (!valid) {
        return { statusCode: 400, body: { error: "The report upload was not valid." } }
    }

    await store.setJSON(partKey(uploadId, part), orders.map(presentOrder))
    if (part !== parts - 1) {
        return { statusCode: 200, body: { accepted: true } }
    }

    const combined = []
    for (let index = 0; index < parts; index += 1) {
        const chunk = await store.get(partKey(uploadId, index), { type: "json" })
        if (!Array.isArray(chunk)) {
            return { statusCode: 409, body: { error: "The report upload was incomplete." } }
        }
        combined.push(...chunk)
    }

    const visible = recentOrders(combined.map(presentOrder), now)
    await store.setJSON(STORE_KEY, {
        updatedAt: now.toISOString(),
        orders: visible
    })
    for (let index = 0; index < parts; index += 1) {
        await store.delete(partKey(uploadId, index))
    }
    return { statusCode: 200, body: { saved: true, count: visible.length } }
}

async function openStore() {
    const { getStore } = require("@netlify/blobs")
    return getStore({ name: STORE_NAME, consistency: "strong" })
}

exports.handler = async function handler(event) {
    if (!event || event.httpMethod !== "POST") {
        return json(405, { error: "Method not allowed" })
    }

    const token = bearerToken(event.headers)
    if (!token) return json(401, { error: "Sign in required" })

    const base = identityBase()
    if (!base) return json(503, { error: "Sign-in is not available on this host" })

    let userResponse
    try {
        userResponse = await fetch(`${base}/.netlify/identity/user`, {
            headers: { Authorization: `Bearer ${token}` }
        })
    } catch (error) {
        return json(503, { error: "Sign-in is not available on this host" })
    }
    if (!userResponse.ok) return json(401, { error: "Sign in required" })

    let payload
    try {
        const raw = event.isBase64Encoded
            ? Buffer.from(event.body || "", "base64").toString("utf8")
            : event.body || ""
        payload = JSON.parse(raw || "")
    } catch (error) {
        return json(400, { error: "The report upload was not valid." })
    }

    let store
    try {
        store = await openStore()
    } catch (error) {
        if (blobsUnconfigured(error)) return json(503, { error: "Work orders could not be saved." })
        return json(503, { error: "Work orders could not be saved." })
    }

    try {
        const result = await saveLoad(await userResponse.json(), payload, store)
        return json(result.statusCode, result.body)
    } catch (error) {
        if (blobsUnconfigured(error)) return json(503, { error: "Work orders could not be saved." })
        return json(503, { error: "Work orders could not be saved." })
    }
}

exports.saveLoad = saveLoad
