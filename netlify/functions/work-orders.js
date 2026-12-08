const { accessFor } = require("../lib/work-order-access")
const { STORE_KEY, STORE_NAME, recentOrders } = require("../lib/work-order-rows")

// Rows live in a private Netlify Blobs store. Do not commit report files here.
function unwrapStored(stored) {
    if (Array.isArray(stored)) return stored
    if (stored && Array.isArray(stored.orders)) return stored.orders
    return []
}

function blobsUnconfigured(error) {
    return Boolean(
        error &&
            (error.name === "MissingBlobsEnvironmentError" ||
                /not been configured to use Netlify Blobs/i.test(String(error.message || "")))
    )
}

async function loadStoredOrders(now = new Date()) {
    let getStore
    try {
        ;({ getStore } = require("@netlify/blobs"))
    } catch (error) {
        return []
    }

    try {
        const store = getStore({ name: STORE_NAME, consistency: "strong" })
        const stored = await store.get(STORE_KEY, { type: "json" })
        return recentOrders(unwrapStored(stored), now)
    } catch (error) {
        if (blobsUnconfigured(error)) return []
        throw error
    }
}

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
    if (!header.startsWith("Bearer ")) {
        return ""
    }
    return header.slice("Bearer ".length).trim()
}

function identityBase() {
    return process.env.URL || process.env.DEPLOY_PRIME_URL || ""
}

exports.handler = async function handler(event) {
    if (!event || event.httpMethod !== "GET") {
        return json(405, { error: "Method not allowed" })
    }

    const token = bearerToken(event.headers)
    if (!token) {
        return json(401, { error: "Sign in required" })
    }

    const base = identityBase()
    if (!base) {
        return json(503, { error: "Sign-in is not available on this host" })
    }

    let userResponse
    try {
        userResponse = await fetch(`${base}/.netlify/identity/user`, {
            headers: { Authorization: `Bearer ${token}` }
        })
    } catch (error) {
        return json(503, { error: "Sign-in is not available on this host" })
    }

    if (!userResponse.ok) {
        return json(401, { error: "Sign in required" })
    }

    const user = await userResponse.json()
    let orders
    try {
        orders = await loadStoredOrders()
    } catch (error) {
        return json(503, { error: "Work orders are not available" })
    }
    return json(200, accessFor(user, orders))
}

exports.loadStoredOrders = loadStoredOrders
