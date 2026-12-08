const { ordersFromMatrices } = require("./work-order-reports")
const { tablesFromFile } = require("./work-order-sheet")

function ordersFromFiles(files, now = new Date()) {
    const matrices = []
    ;(files || []).forEach((file) => {
        tablesFromFile(file.content, file.filename).forEach((matrix) => matrices.push(matrix))
    })
    return ordersFromMatrices(matrices, now)
}

module.exports = {
    ordersFromFiles
}
