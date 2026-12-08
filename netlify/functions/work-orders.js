const { accessFor } = require("../lib/work-order-access")

// Work orders stay out of the website repository. This list is empty until a
// private store is connected. Do not commit report rows here.
const WORK_ORDERS = []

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
    return json(200, accessFor(user, WORK_ORDERS))
}
