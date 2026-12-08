/**
 * Who can see which work orders.
 * Orders are not stored in this repository. Callers pass the private list.
 * A vendor match is the vendor name on the account, not a password.
 */

const { presentOrder } = require("./work-order-rows")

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

function sameVendor(orderVendor, accountVendor) {
    return orderVendor.trim().toLowerCase() === accountVendor.trim().toLowerCase()
}

function accessFor(user, orders) {
    const list = Array.isArray(orders) ? orders.map(presentOrder) : []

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
        orders: list.filter((order) => sameVendor(order.vendor, vendor))
    }
}

module.exports = {
    accessFor,
    isAdmin,
    vendorNameOf
}
