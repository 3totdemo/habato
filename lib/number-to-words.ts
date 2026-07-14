/**
 * Chuyển số tiền thành chữ tiếng Việt
 * VD: 34490000 → "Ba mươi bốn triệu bốn trăm chín mươi nghìn đồng chẵn"
 */

const DIGITS = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
]

/** Đọc 3 chữ số (000-999) */
function readTriple(num: number, isFullTriple: boolean): string {
  const hundred = Math.floor(num / 100)
  const ten = Math.floor((num % 100) / 10)
  const unit = num % 10
  let result = ""

  if (hundred > 0) {
    result += DIGITS[hundred] + " trăm"
    if (ten === 0 && unit > 0) result += " lẻ"
  } else if (isFullTriple && (ten > 0 || unit > 0)) {
    // Nhóm giữa (VD: 1.005.000) cần đọc "không trăm"
    result += "không trăm"
    if (ten === 0 && unit > 0) result += " lẻ"
  }

  if (ten > 1) {
    result += " " + DIGITS[ten] + " mươi"
    if (unit === 1) result += " mốt"
    else if (unit === 5) result += " lăm"
    else if (unit > 0) result += " " + DIGITS[unit]
  } else if (ten === 1) {
    result += " mười"
    if (unit === 1) result += " một"
    else if (unit === 5) result += " lăm"
    else if (unit > 0) result += " " + DIGITS[unit]
  } else if (unit > 0) {
    result += " " + DIGITS[unit]
  }

  return result.trim()
}

/**
 * Đọc số tiền VND thành chữ
 */
export function numberToWords(amount: number): string {
  if (amount === 0) return "Không đồng"
  if (amount < 0) return "Âm " + numberToWords(-amount).toLowerCase()

  const UNITS = ["", " nghìn", " triệu", " tỷ", " nghìn tỷ"]
  const triples: number[] = []
  let n = Math.floor(amount)

  while (n > 0) {
    triples.push(n % 1000)
    n = Math.floor(n / 1000)
  }

  const parts: string[] = []
  for (let i = triples.length - 1; i >= 0; i--) {
    if (triples[i] === 0) continue
    // Nhóm không phải nhóm đầu tiên → đọc đủ "không trăm"
    const isFull = i < triples.length - 1
    parts.push(readTriple(triples[i], isFull) + UNITS[i])
  }

  let result = parts.join(" ").trim()
  // Viết hoa chữ cái đầu
  result = result.charAt(0).toUpperCase() + result.slice(1)

  return result + " đồng chẵn"
}