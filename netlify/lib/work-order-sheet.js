const zlib = require("node:zlib")

function decodeXml(value) {
    return String(value || "")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
        .replace(/&amp;/g, "&")
}

function findEocd(bytes) {
    const min = Math.max(0, bytes.length - 22 - 65535)
    for (let index = bytes.length - 22; index >= min; index -= 1) {
        if (bytes.readUInt32LE(index) === 0x06054b50) return index
    }
    return -1
}

function readZip(buffer) {
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
    const eocd = findEocd(bytes)
    if (eocd < 0) throw new Error("Not an Excel workbook")

    const count = bytes.readUInt16LE(eocd + 10)
    let offset = bytes.readUInt32LE(eocd + 16)
    const files = new Map()

    for (let index = 0; index < count; index += 1) {
        if (bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error("Not an Excel workbook")
        const method = bytes.readUInt16LE(offset + 10)
        const compressedSize = bytes.readUInt32LE(offset + 20)
        const nameLength = bytes.readUInt16LE(offset + 28)
        const extraLength = bytes.readUInt16LE(offset + 30)
        const commentLength = bytes.readUInt16LE(offset + 32)
        const localOffset = bytes.readUInt32LE(offset + 42)
        const name = bytes.slice(offset + 46, offset + 46 + nameLength).toString("utf8").replace(/\\/g, "/")
        const localNameLength = bytes.readUInt16LE(localOffset + 26)
        const localExtraLength = bytes.readUInt16LE(localOffset + 28)
        const dataStart = localOffset + 30 + localNameLength + localExtraLength
        const compressed = bytes.slice(dataStart, dataStart + compressedSize)
        let data = compressed
        if (method === 8) data = zlib.inflateRawSync(compressed)
        else if (method !== 0) throw new Error("Unsupported Excel compression")
        files.set(name, data)
        offset += 46 + nameLength + extraLength + commentLength
    }

    return files
}

function xmlText(fragment) {
    const texts = []
    const pattern = /<t\b[^>]*>([\s\S]*?)<\/t>/g
    let match = pattern.exec(fragment)
    while (match) {
        texts.push(decodeXml(match[1]))
        match = pattern.exec(fragment)
    }
    return texts.join("")
}

function sharedStrings(xml) {
    const strings = []
    const parts = String(xml || "").split(/<si\b[^>]*>/).slice(1)
    parts.forEach((part) => {
        strings.push(xmlText(part.split("</si>")[0]))
    })
    return strings
}

function columnIndex(ref) {
    const letters = String(ref || "").match(/^[A-Z]+/i)
    if (!letters) return 0
    let index = 0
    for (const character of letters[0].toUpperCase()) {
        index = index * 26 + (character.charCodeAt(0) - 64)
    }
    return index - 1
}

function sheetMatrix(xml, strings) {
    const rows = new Map()
    const rowPattern = /<row\b([^>]*)>([\s\S]*?)<\/row>/g
    let rowMatch = rowPattern.exec(xml)
    let fallbackRow = 1
    while (rowMatch) {
        const rowNumber = Number((rowMatch[1].match(/\br="(\d+)"/) || [])[1] || fallbackRow)
        fallbackRow = rowNumber + 1
        const cells = []
        const cellPattern = /<c\b([^>]*?)\/>|<c\b([^>]*)>([\s\S]*?)<\/c>/g
        let cellMatch = cellPattern.exec(rowMatch[2])
        while (cellMatch) {
            const attrs = cellMatch[1] || cellMatch[2] || ""
            const body = cellMatch[3] || ""
            const ref = (attrs.match(/\br="([A-Z]+\d+)"/i) || [])[1] || ""
            const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || ""
            const index = columnIndex(ref)
            let value = ""
            if (type === "inlineStr") value = xmlText(body)
            else {
                const raw = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || ""
                value = decodeXml(raw)
                if (type === "s") value = strings[Number(value)] || ""
            }
            cells[index] = value
            cellMatch = cellPattern.exec(rowMatch[2])
        }
        rows.set(rowNumber, cells)
        rowMatch = rowPattern.exec(xml)
    }

    const numbers = [...rows.keys()].sort((left, right) => left - right)
    if (!numbers.length) return []
    const width = Math.max(...numbers.map((number) => (rows.get(number) || []).length))
    return numbers.map((number) => {
        const cells = rows.get(number) || []
        const line = []
        for (let index = 0; index < width; index += 1) {
            line.push(cells[index] == null ? "" : String(cells[index]))
        }
        return line
    })
}

function sheetPaths(files) {
    const workbook = files.get("xl/workbook.xml")
    const rels = files.get("xl/_rels/workbook.xml.rels")
    if (!workbook || !rels) throw new Error("Not an Excel workbook")
    const workbookXml = workbook.toString("utf8")
    const relXml = rels.toString("utf8")
    const paths = []
    const sheetPattern = /<sheet\b[^>]*>/g
    let sheetMatch = sheetPattern.exec(workbookXml)
    while (sheetMatch) {
        const id = (sheetMatch[0].match(/\br:id="([^"]+)"/) || [])[1]
        const rel = id && relXml.match(new RegExp(`<Relationship\\b[^>]*\\bId="${id}"[^>]*>`))
        const target = rel && (rel[0].match(/\bTarget="([^"]+)"/) || [])[1]
        if (target) {
            const clean = target.replace(/^\/+/, "")
            paths.push(clean.startsWith("xl/") ? clean : `xl/${clean}`)
        }
        sheetMatch = sheetPattern.exec(workbookXml)
    }
    if (!paths.length) throw new Error("Excel workbook has no sheet")
    return paths
}

function sheetsFromXlsx(buffer) {
    const files = readZip(buffer)
    const strings = sharedStrings((files.get("xl/sharedStrings.xml") || Buffer.from("")).toString("utf8"))
    return sheetPaths(files).map((path) => {
        const sheet = files.get(path)
        if (!sheet) return []
        return sheetMatrix(sheet.toString("utf8"), strings)
    })
}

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

function isZip(buffer) {
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
}

function tablesFromFile(content, filename) {
    const bytes = Buffer.isBuffer(content) ? content : Buffer.from(String(content || ""))
    const name = String(filename || "").toLowerCase()
    if (name.endsWith(".xls") && !isZip(bytes)) {
        throw new Error("Save the report as CSV or .xlsx. The older .xls format is not read.")
    }
    if (name.endsWith(".csv") || name.endsWith(".txt") || !isZip(bytes)) {
        return [parseCsv(bytes.toString("utf8"))]
    }
    return sheetsFromXlsx(bytes)
}

module.exports = {
    parseCsv,
    sheetsFromXlsx,
    tablesFromFile
}
