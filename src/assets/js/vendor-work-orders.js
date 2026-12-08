const hostNote = document.querySelector("#vendor-host-note")
const signInPanel = document.querySelector("#vendor-sign-in")
const signedInPanel = document.querySelector("#vendor-signed-in")
const signInButton = document.querySelector("#vendor-sign-in-button")
const signOutButton = document.querySelector("#vendor-sign-out")
const authStatus = document.querySelector("#vendor-auth-status")
const signedInAs = document.querySelector("#vendor-signed-in-as")
const ownList = document.querySelector("#vendor-own-list")
const ownBody = document.querySelector("#vendor-own-body")
const ownEmpty = document.querySelector("#vendor-own-empty")
const adminLog = document.querySelector("#vendor-admin-log")
const adminBody = document.querySelector("#vendor-admin-body")
const adminEmpty = document.querySelector("#vendor-admin-empty")
const loadButton = document.querySelector("#vendor-load-reports")
const loadStatus = document.querySelector("#vendor-load-status")
const workOrderFile = document.querySelector("#vendor-work-order-file")
const billFile = document.querySelector("#vendor-bill-file")
let signedInUser = null

function show(element, visible) {
    if (!element) return
    element.hidden = !visible
}

function setStatus(message) {
    if (!authStatus) return
    authStatus.textContent = message || ""
    show(authStatus, Boolean(message))
}

function badge(text, className) {
    const span = document.createElement("span")
    span.className = `cs-status ${className}`
    span.textContent = text
    return span
}

function cell(label, value) {
    const td = document.createElement("td")
    td.dataset.label = label
    td.textContent = value || "—"
    return td
}

function jobStatusCell(order) {
    const td = document.createElement("td")
    td.dataset.label = "Job status"
    if (order.jobStatus === "Overdue") {
        td.append(badge(order.jobStatus, "cs-status-problem"))
        return td
    }
    td.textContent = order.jobStatus || "—"
    return td
}

function paymentCell(order) {
    const td = document.createElement("td")
    td.dataset.label = "Payment"
    if (order.jobStatus === "Overdue" || !order.payment) {
        td.textContent = "—"
        return td
    }
    if (order.payment === "Paid") {
        td.append(badge(order.payment, "cs-status-paid"))
        return td
    }
    if (order.payment === "Awaiting payment") {
        td.append(badge(order.payment, "cs-status-waiting"))
        return td
    }
    td.textContent = order.payment
    return td
}

function fillRow(row, order, includeVendor) {
    if (includeVendor) {
        row.append(cell("Vendor", order.vendor))
    }
    row.append(cell("Property", order.property))
    row.append(cell("Work order", order.workOrder))
    row.append(jobStatusCell(order))
    row.append(paymentCell(order))
    row.append(cell("Date", order.date))
}

function renderOrders(body, orders, includeVendor) {
    body.replaceChildren()
    orders.forEach((order) => {
        const row = document.createElement("tr")
        fillRow(row, order, includeVendor)
        body.append(row)
    })
}

function showSignedOut() {
    signedInUser = null
    show(hostNote, true)
    show(signInPanel, true)
    show(signedInPanel, false)
    show(ownList, false)
    show(adminLog, false)
    setLoadStatus("")
}

function setLoadStatus(message) {
    if (!loadStatus) return
    loadStatus.textContent = message || ""
    show(loadStatus, Boolean(message))
}

function readFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ""))
        reader.onerror = () => reject(new Error("That file could not be read."))
        reader.readAsText(file)
    })
}

function accessToken(user) {
    if (user && typeof user.jwt === "function") return user.jwt()
    return Promise.resolve(user && user.token && user.token.access_token)
}

function chunksOf(orders) {
    const chunks = []
    let current = []
    let size = 2
    orders.forEach((order) => {
        const piece = JSON.stringify(order)
        if (current.length && size + piece.length > 350000) {
            chunks.push(current)
            current = []
            size = 2
        }
        current.push(order)
        size += piece.length + 1
    })
    if (!chunks.length || current.length) chunks.push(current)
    return chunks
}

function uploadId() {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

async function postChunk(user, id, part, parts, orders) {
    const token = await accessToken(user)
    const response = await fetch("/.netlify/functions/work-orders-load", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token || ""}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ uploadId: id, part, parts, orders })
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
        throw new Error(body.error || "The reports could not be saved.")
    }
    return body
}

async function loadReports() {
    const user = signedInUser
    if (!user || !loadButton) return
    const work = workOrderFile && workOrderFile.files && workOrderFile.files[0]
    const bill = billFile && billFile.files && billFile.files[0]
    if (!work || !bill) {
        setLoadStatus("Choose both the work order CSV and the bill detail CSV.")
        return
    }
    const parser = window.vendorWorkOrderReports
    if (!parser || typeof parser.ordersFromTexts !== "function") {
        setLoadStatus("The report reader did not load.")
        return
    }

    loadButton.disabled = true
    setLoadStatus("Reading the files in this browser.")
    try {
        const rows = parser.ordersFromTexts(await readFile(work), await readFile(bill))
        const chunks = chunksOf(rows)
        const id = uploadId()
        for (let part = 0; part < chunks.length; part += 1) {
            setLoadStatus(`Saving ${rows.length} work orders.`)
            await postChunk(user, id, part, chunks.length, chunks[part])
        }
        if (workOrderFile) workOrderFile.value = ""
        if (billFile) billFile.value = ""
        setLoadStatus(`Saved ${rows.length} work orders.`)
        await showSignedIn(user)
        setLoadStatus(`Saved ${rows.length} work orders.`)
    } catch (error) {
        setLoadStatus(error && error.message ? error.message : "The reports could not be saved.")
    } finally {
        loadButton.disabled = false
    }
}

async function identityEnabled() {
    try {
        const response = await fetch("/.netlify/identity/settings", {
            headers: { Accept: "application/json" }
        })
        return response.ok
    } catch (error) {
        return false
    }
}

async function loadOrders(user) {
    const token = typeof user.jwt === "function" ? await user.jwt() : user.token && user.token.access_token
    const response = await fetch("/.netlify/functions/work-orders", {
        headers: { Authorization: `Bearer ${token || ""}` }
    })
    if (!response.ok) {
        throw new Error("The work order list could not be loaded.")
    }
    return response.json()
}

async function showSignedIn(user) {
    signedInUser = user
    show(hostNote, false)
    show(signInPanel, false)
    show(signedInPanel, true)
    if (signedInAs) {
        signedInAs.textContent = user.email ? `Signed in as ${user.email}` : "Signed in"
    }

    let result
    try {
        result = await loadOrders(user)
    } catch (error) {
        setStatus("Signed in, but the work order list is not available from this host yet.")
        show(ownList, false)
        show(adminLog, false)
        return
    }

    setStatus("")
    const orders = Array.isArray(result.orders) ? result.orders : []

    if (result.role === "admin") {
        show(ownList, false)
        show(adminLog, true)
        renderOrders(adminBody, orders, true)
        show(adminEmpty, orders.length === 0)
        if (adminBody) adminBody.hidden = orders.length === 0
        return
    }

    show(adminLog, false)
    show(ownList, true)
    if (result.unlinked) {
        renderOrders(ownBody, [], false)
        show(ownEmpty, true)
        if (ownEmpty) {
            ownEmpty.textContent = "This account is not linked to a vendor, so no jobs are shown."
        }
        if (ownBody) ownBody.hidden = true
        return
    }

    renderOrders(ownBody, orders, false)
    show(ownEmpty, orders.length === 0)
    if (ownEmpty) {
        ownEmpty.textContent = "No work orders are stored for this vendor yet."
    }
    if (ownBody) ownBody.hidden = orders.length === 0
}

function bindIdentity() {
    const identity = window.netlifyIdentity
    if (!identity) {
        setStatus("Sign-in did not load. A private login cannot run in this browser yet.")
        return
    }

    identity.on("init", (user) => {
        if (user) {
            showSignedIn(user)
        } else {
            showSignedOut()
        }
    })

    identity.on("login", (user) => {
        identity.close()
        showSignedIn(user)
    })

    identity.on("logout", () => {
        showSignedOut()
    })

    identity.on("error", () => {
        setStatus("Sign-in failed. Netlify Identity may still be turned off for this site.")
    })

    if (signInButton) {
        signInButton.addEventListener("click", () => {
            identity.open("login")
        })
    }

    if (signOutButton) {
        signOutButton.addEventListener("click", () => {
            identity.logout()
        })
    }
}

async function start() {
    const loadForm = document.querySelector("#vendor-admin-load")
    if (loadForm) {
        loadForm.addEventListener("submit", (event) => {
            event.preventDefault()
        })
    }
    if (loadButton) {
        loadButton.addEventListener("click", () => {
            loadReports()
        })
    }
    showSignedOut()
    const enabled = await identityEnabled()
    if (!enabled) {
        setStatus(
            "A private sign-in cannot run on this host yet. Netlify Identity is not turned on, and this website does not store a password."
        )
    }
    bindIdentity()
}

start()
