/**
 * Who can see which work orders.
 * Orders are not stored in this repository. Callers pass the private list.
 * A vendor match is the vendor name on the account, not a password.
 */

function rolesOf(user) {
    const roles = user && user.app_metadata && user.app_metadata.roles
    return Array.isArray(roles) ? roles : []
}

function vendorNameOf(user) {
    const vendor = user && user.app_metadata && user.app_metadata.vendor
    return typeof vendor === "string" ? vendor.trim() : ""
}

function isAdmin(user) {
    return rolesOf(user).includes("admin")
}

function publicOrder(order) {
    return {
        vendor: order.vendor || "",
        property: order.property || "",
        workOrder: order.workOrder || "",
        jobStatus: order.jobStatus || "",
        payment: order.jobStatus === "Overdue" ? "" : order.payment || "",
        date: order.date || ""
    }
}

function accessFor(user, orders) {
    const list = Array.isArray(orders) ? orders.map(publicOrder) : []

    if (isAdmin(user)) {
        return {
            role: "admin",
            orders: list
        }
    }

    const vendor = vendorNameOf(user)
    if (!vendor) {
        return {
            role: "vendor",
            vendor: "",
            unlinked: true,
            orders: []
        }
    }

    return {
        role: "vendor",
        vendor,
        unlinked: false,
        orders: list.filter((order) => order.vendor === vendor)
    }
}

module.exports = {
    accessFor,
    isAdmin,
    vendorNameOf
}
