const { parseCsv } = require("./work-order-csv")
const { ordersFromMatrices } = require("./work-order-reports")

function ordersFromTexts(workText, billText, now = new Date()) {
    return ordersFromMatrices([parseCsv(workText), parseCsv(billText)], now)
}

module.exports = {
    ordersFromTexts
}
