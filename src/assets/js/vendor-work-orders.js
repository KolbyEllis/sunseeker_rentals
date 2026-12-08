const inviteToken = window.__sunseekerInviteToken || ""
const inviteEmail = window.__sunseekerInviteEmail || ""
let inviteFinished = false

const inviteForm = document.querySelector("#vendor-invite")
const inviteEmailInput = document.querySelector("#vendor-invite-email")
const invitePasswordInput = document.querySelector("#vendor-invite-password")
const inviteError = document.querySelector("#vendor-invite-error")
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

function showInviteError(message) {
    if (!inviteError) return
    inviteError.textContent = message || ""
    show(inviteError, Boolean(message))
}

function lockInviteEmail() {
    if (!inviteEmailInput) return
    inviteEmailInput.readOnly = true
    inviteEmailInput.setAttribute("readonly", "")
    inviteEmailInput.setAttribute("aria-readonly", "true")
    inviteEmailInput.value = inviteEmail
}

function showInviteForm() {
    lockInviteEmail()
    show(hostNote, false)
    show(signInPanel, false)
    show(signedInPanel, false)
    show(inviteForm, true)
    show(ownList, false)
    show(adminLog, false)
}

function showSignedOut() {
    if (inviteToken && !inviteFinished) {
        showInviteForm()
        return
    }
    show(inviteForm, false)
    show(hostNote, true)
    show(signInPanel, true)
    show(signedInPanel, false)
    show(ownList, false)
    show(adminLog, false)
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
    show(inviteForm, false)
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

    let identityApi = null

    identity.on("init", (user) => {
        identityApi = identity.gotrue
        if (inviteToken && !inviteFinished) {
            identity.close()
            showInviteForm()
            return
        }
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
        if (inviteToken && !inviteFinished) return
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

    if (inviteEmailInput) {
        const blockEdit = (event) => event.preventDefault()
        inviteEmailInput.addEventListener("beforeinput", blockEdit)
        inviteEmailInput.addEventListener("paste", blockEdit)
        inviteEmailInput.addEventListener("drop", blockEdit)
        inviteEmailInput.addEventListener("keydown", (event) => {
            if (event.key === "Tab") return
            event.preventDefault()
        })
    }

    if (inviteForm) {
        inviteForm.addEventListener("submit", async (event) => {
            event.preventDefault()
            if (!inviteToken) return
            const password = invitePasswordInput ? invitePasswordInput.value : ""
            const submitButton = inviteForm.querySelector("button")
            if (submitButton) submitButton.disabled = true
            showInviteError("")
            if (!identityApi) {
                showInviteError("Sign-in is still loading. Try again in a moment.")
                if (submitButton) submitButton.disabled = false
                return
            }
            try {
                const user = await identityApi.acceptInvite(inviteToken, password, true)
                inviteFinished = true
                if (invitePasswordInput) invitePasswordInput.value = ""
                if (window.location.pathname !== "/vendors/work-orders/") {
                    window.location.assign("/vendors/work-orders/")
                    return
                }
                await showSignedIn(user)
            } catch (error) {
                const detail = error && (error.message || (error.json && (error.json.msg || error.json.error_description)))
                if (typeof detail === "string" && /password/i.test(detail)) {
                    showInviteError("Choose a longer password and try again.")
                } else {
                    showInviteError("That invite link could not be completed. Ask SunSeeker Rentals to send a new invite.")
                }
            } finally {
                if (submitButton) submitButton.disabled = false
            }
        })
    }
}

async function start() {
    if (inviteToken) {
        showInviteForm()
    } else {
        showSignedOut()
    }
    const enabled = await identityEnabled()
    if (!enabled) {
        const message = "A private sign-in cannot run on this host yet. Netlify Identity is not turned on, and this website does not store a password."
        if (inviteToken) {
            showInviteError(message)
        } else {
            setStatus(message)
        }
    }
    bindIdentity()
}

start()
