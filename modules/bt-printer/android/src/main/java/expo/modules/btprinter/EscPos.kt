package expo.modules.btprinter

import java.io.ByteArrayOutputStream

/** Ảnh đen trắng 1 bit/điểm, mỗi hàng `bytesPerRow` byte (bit cao = điểm bên trái, 1 = in đen). */
internal class MonoImage(val data: ByteArray, val bytesPerRow: Int, val height: Int) {
  private fun blank(row: Int): Boolean {
    val start = row * bytesPerRow
    for (i in start until start + bytesPerRow) if (data[i].toInt() != 0) return false
    return true
  }

  /** Bỏ phần trắng đầu và cuối (trang PDF dài hơn phiếu) cho đỡ tốn giấy. */
  fun trimmed(): MonoImage {
    var top = 0
    while (top < height && blank(top)) top++
    var bottom = height
    while (bottom > top && blank(bottom - 1)) bottom--
    if (top == 0 && bottom == height) return this
    return MonoImage(data.copyOfRange(top * bytesPerRow, bottom * bytesPerRow), bytesPerRow, bottom - top)
  }
}

internal object EscPos {
  /** Số hàng điểm mỗi lệnh ảnh: nhỏ để máy in rẻ (bộ đệm ít) không in rác. */
  private const val BAND_ROWS = 64

  /** Điểm sáng hơn mức này in trắng; chữ khử răng cưa (xám) vẫn ra đen cho rõ. */
  const val THRESHOLD = 160

  /** 1 hàng điểm ảnh ARGB → 1 hàng bit (đen = 1). */
  fun packRow(pixels: IntArray, width: Int, out: ByteArray) {
    out.fill(0)
    for (x in 0 until width) {
      val p = pixels[x]
      val r = (p shr 16) and 0xFF
      val g = (p shr 8) and 0xFF
      val b = p and 0xFF
      if ((r * 299 + g * 587 + b * 114) / 1000 < THRESHOLD) {
        out[x shr 3] = (out[x shr 3].toInt() or (0x80 ushr (x and 7))).toByte()
      }
    }
  }

  /**
   * Lệnh ESC/POS in ảnh: khởi động máy in, gửi ảnh theo từng dải (`GS v 0`),
   * đẩy giấy qua dao xé rồi cắt (máy không có dao tự bỏ qua lệnh cắt).
   */
  fun raster(img: MonoImage): ByteArray {
    val out = ByteArrayOutputStream(img.data.size + (img.height / BAND_ROWS + 1) * 8 + 16)
    out.write(byteArrayOf(0x1B, 0x40)) // ESC @
    var y = 0
    while (y < img.height) {
      val rows = minOf(BAND_ROWS, img.height - y)
      out.write(
        byteArrayOf(
          0x1D, 0x76, 0x30, 0x00, // GS v 0, cỡ thường
          (img.bytesPerRow and 0xFF).toByte(),
          ((img.bytesPerRow shr 8) and 0xFF).toByte(),
          (rows and 0xFF).toByte(),
          ((rows shr 8) and 0xFF).toByte(),
        ),
      )
      out.write(img.data, y * img.bytesPerRow, rows * img.bytesPerRow)
      y += rows
    }
    out.write(byteArrayOf(0x1B, 0x64, 0x04)) // ESC d 4: đẩy 4 dòng
    out.write(byteArrayOf(0x1D, 0x56, 0x42, 0x00)) // GS V B 0: cắt giấy
    return out.toByteArray()
  }
}
