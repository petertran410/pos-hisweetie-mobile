package expo.modules.btprinter

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlin.math.roundToInt

/** Cổng nối tiếp Bluetooth (SPP) mà máy in nhiệt dùng. */
private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

/** Mỗi lần ghi ra cổng Bluetooth. */
private const val WRITE_CHUNK = 4096

/** Mã lỗi (`code`) để JS báo tiếng Việt; câu chữ ở đây chỉ để đọc log. */
internal class BtException(code: String, message: String, cause: Throwable? = null) :
  CodedException(code, message, cause)

/**
 * In thẳng tới máy in nhiệt Bluetooth (ESC/POS), không qua dịch vụ in của Android:
 * vẽ file PDF phiếu thành ảnh đen trắng đúng bề ngang giấy rồi gửi qua cổng SPP.
 * Chỉ dùng máy đã ghép đôi trong Cài đặt › Bluetooth nên không cần quyền dò/vị trí.
 */
@SuppressLint("MissingPermission")
class BtPrinterModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BtPrinter")

    /** Máy đã ghép đôi: `{ name, address, printer }` (`printer`: thiết bị tự báo là máy in). */
    AsyncFunction("pairedDevices") Coroutine { ->
      withContext(Dispatchers.IO) { pairedDevices() }
    }

    /** In file PDF (`file://` hoặc `content://`) ra máy có địa chỉ `address`, rộng `widthDots` điểm. */
    AsyncFunction("printPdf") Coroutine { address: String, pdfUri: String, widthDots: Int ->
      withContext(Dispatchers.IO) { printPdf(address, pdfUri, widthDots) }
    }
  }

  private fun readyAdapter(): BluetoothAdapter {
    val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
      ?: throw BtException("ERR_BT_UNAVAILABLE", "Bluetooth is not available")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
      context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
    ) {
      throw BtException("ERR_BT_PERMISSION", "BLUETOOTH_CONNECT not granted")
    }
    if (!adapter.isEnabled) throw BtException("ERR_BT_OFF", "Bluetooth is off")
    return adapter
  }

  private fun pairedDevices(): List<Map<String, Any>> {
    val adapter = readyAdapter()
    return adapter.bondedDevices.orEmpty().map { d ->
      mapOf(
        "name" to (d.name?.takeIf { it.isNotBlank() } ?: d.address),
        "address" to d.address,
        "printer" to (d.bluetoothClass?.majorDeviceClass == BluetoothClass.Device.Major.IMAGING),
      )
    }
  }

  private suspend fun printPdf(address: String, pdfUri: String, widthDots: Int) {
    val adapter = readyAdapter()
    if (widthDots !in 64..2048) throw BtException("ERR_BT_PDF", "Invalid width $widthDots")
    // Dựng lệnh in trước khi nối: giữ kết nối càng ngắn càng tốt.
    val data = EscPos.raster(renderPdf(pdfUri, widthDots))
    val device = try {
      adapter.getRemoteDevice(address)
    } catch (e: IllegalArgumentException) {
      throw BtException("ERR_BT_CONNECT", "Invalid address", e)
    }
    if (device.type == BluetoothDevice.DEVICE_TYPE_LE) {
      throw BtException("ERR_BT_LE_ONLY", "Printer only supports Bluetooth LE")
    }
    val socket = connect(adapter, device)
    try {
      val out = socket.outputStream
      var offset = 0
      while (offset < data.size) {
        val n = minOf(WRITE_CHUNK, data.size - offset)
        out.write(data, offset, n)
        offset += n
      }
      out.flush()
      // Ngắt ngay thì phần cuối còn trong bộ đệm Bluetooth có thể bị mất: chờ theo cỡ dữ liệu.
      delay((data.size / 16L + 500L).coerceAtMost(30_000L))
    } catch (e: IOException) {
      throw BtException("ERR_BT_SEND", "Connection lost while printing", e)
    } finally {
      try {
        socket.close()
      } catch (_: IOException) {
      }
    }
  }

  private fun connect(adapter: BluetoothAdapter, device: BluetoothDevice): BluetoothSocket {
    // Đang dò thiết bị thì nối rất chậm. Android 12+ cần quyền dò mới hủy được: không có thì bỏ qua.
    try {
      if (adapter.isDiscovering) adapter.cancelDiscovery()
    } catch (_: SecurityException) {
    }
    val makers: List<() -> BluetoothSocket> = listOf(
      { device.createRfcommSocketToServiceRecord(SPP_UUID) },
      { device.createInsecureRfcommSocketToServiceRecord(SPP_UUID) },
      // Một số máy in rẻ không khai báo dịch vụ SPP: nối thẳng kênh 1.
      {
        device.javaClass.getMethod("createRfcommSocket", Int::class.javaPrimitiveType)
          .invoke(device, 1) as BluetoothSocket
      },
    )
    var last: Exception? = null
    for (make in makers) {
      val socket = try {
        make()
      } catch (e: Exception) {
        last = e
        continue
      }
      try {
        socket.connect()
        return socket
      } catch (e: IOException) {
        last = e
        try {
          socket.close()
        } catch (_: IOException) {
        }
      }
    }
    throw BtException("ERR_BT_CONNECT", "Cannot connect to ${device.address}", last)
  }

  /** Mọi trang PDF → 1 ảnh đen trắng rộng `widthDots` điểm, nối liền từ trên xuống, bỏ phần trắng 2 đầu. */
  private fun renderPdf(pdfUri: String, widthDots: Int): MonoImage {
    val bytesPerRow = (widthDots + 7) / 8
    val rows = ByteArrayOutputStream()
    var height = 0
    val pfd = openPdf(pdfUri)
    val renderer = try {
      PdfRenderer(pfd)
    } catch (e: Exception) {
      pfd.close()
      throw BtException("ERR_BT_PDF", "Cannot open PDF", e)
    }
    // PdfRenderer giữ và tự đóng file khi đóng.
    renderer.use {
      val pixels = IntArray(widthDots)
      val packed = ByteArray(bytesPerRow)
      for (i in 0 until renderer.pageCount) {
        renderer.openPage(i).use { page ->
          val pageHeight = (page.height.toDouble() * widthDots / page.width).roundToInt().coerceAtLeast(1)
          val bitmap = Bitmap.createBitmap(widthDots, pageHeight, Bitmap.Config.ARGB_8888)
          try {
            bitmap.eraseColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
            for (y in 0 until pageHeight) {
              bitmap.getPixels(pixels, 0, widthDots, 0, y, widthDots, 1)
              EscPos.packRow(pixels, widthDots, packed)
              rows.write(packed)
            }
            height += pageHeight
          } finally {
            bitmap.recycle()
          }
        }
      }
    }
    return MonoImage(rows.toByteArray(), bytesPerRow, height).trimmed()
  }

  private fun openPdf(uri: String): ParcelFileDescriptor {
    val parsed = Uri.parse(uri)
    val pfd = try {
      when (parsed.scheme) {
        "content" -> context.contentResolver.openFileDescriptor(parsed, "r")
        "file", null -> ParcelFileDescriptor.open(File(parsed.path ?: uri), ParcelFileDescriptor.MODE_READ_ONLY)
        else -> null
      }
    } catch (e: IOException) {
      throw BtException("ERR_BT_PDF", "Cannot read $uri", e)
    } catch (e: SecurityException) {
      throw BtException("ERR_BT_PDF", "Cannot read $uri", e)
    }
    return pfd ?: throw BtException("ERR_BT_PDF", "Unsupported URI $uri")
  }
}
