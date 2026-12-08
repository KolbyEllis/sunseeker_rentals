function parseCsv(text) {
    const source = String(text || "").replace(/^\uFEFF/, "")
    const rows = []
    let row = []
    let cell = ""
    let quoted = false

    for (let index = 0; index < source.length; index += 1) {
        const character = source[index]
        if (quoted) {
            if (character === '"') {
                if (source[index + 1] === '"') {
                    cell += '"'
                    index += 1
                } else {
                    quoted = false
                }
            } else {
                cell += character
            }
            continue
        }
        if (character === '"') {
            quoted = true
        } else if (character === ",") {
            row.push(cell)
            cell = ""
        } else if (character === "\n") {
            row.push(cell)
            rows.push(row)
            row = []
            cell = ""
        } else if (character !== "\r") {
            cell += character
        }
    }

    if (cell.length || row.length) {
        row.push(cell)
        rows.push(row)
    }

    return rows.filter((line) => line.some((value) => String(value || "").trim() !== ""))
}

module.exports = {
    parseCsv
}
