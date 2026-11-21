package cc.ctkplayground.steamtracker.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File

@Serializable
data class OfflineImageMeta(
    val id: Int,
    val sortOrder: Int = 0,
    val originalFilename: String = "",
    val mimeType: String = "",
    val fileSizeBytes: Long = 0,
)

@Serializable
data class OfflineEbookMeta(
    val id: Int,
    val title: String = "",
    val originalFilename: String = "",
    val kind: String = "pdf",
    val fileSizeBytes: Long = 0,
    val pageCount: Int = 0,
    val currentPage: Int = 1,
    val percentComplete: Double = 0.0,
    val folderId: Int? = null,
    val images: List<OfflineImageMeta> = emptyList(),
) {
    fun toEbook(): Ebook = Ebook(
        id = id,
        userId = 0,
        folderId = folderId,
        title = title,
        originalFilename = originalFilename,
        kind = kind,
        fileSizeBytes = fileSizeBytes,
        pageCount = pageCount,
        currentPage = currentPage,
        percentComplete = percentComplete,
    )

    fun toImages(): List<EbookImage> = images.map { image ->
        EbookImage(
            id = image.id,
            sortOrder = image.sortOrder,
            originalFilename = image.originalFilename,
            mimeType = image.mimeType,
            fileSizeBytes = image.fileSizeBytes,
        )
    }
}

/** Books the user saved under filesDir. Present only after the files and meta are both written. */
class EbookOfflineStore(context: Context) {
    private val root = File(context.applicationContext.filesDir, "ebooks")
    private val json = Json { ignoreUnknownKeys = true }

    fun savedIds(): Set<Int> = synchronized(this) {
        root.listFiles()?.mapNotNull { dir ->
            val id = dir.name.toIntOrNull() ?: return@mapNotNull null
            if (isComplete(id)) id else null
        }?.toSet() ?: emptySet()
    }

    fun read(id: Int): OfflineEbookMeta? = synchronized(this) {
        if (!isComplete(id)) return null
        readMeta(id)
    }

    fun list(folderQuery: String?): List<Ebook> {
        val books = savedIds().mapNotNull { read(it)?.toEbook() }
        return when (folderQuery) {
            null -> books
            "unfiled" -> books.filter { it.folderId == null }
            else -> {
                val folderId = folderQuery.toIntOrNull()
                books.filter { it.folderId == folderId }
            }
        }.sortedBy { it.title.ifBlank { it.originalFilename }.lowercase() }
    }

    fun pdfFile(id: Int): File? {
        val file = File(bookDir(id), PDF_NAME)
        return file.takeIf { it.isFile && it.length() > 0L }
    }

    fun imageFile(ebookId: Int, imageId: Int): File? {
        val file = File(imageDir(ebookId), imageId.toString())
        return file.takeIf { it.isFile && it.length() > 0L }
    }

    fun preparePdf(id: Int): File {
        val dir = bookDir(id)
        dir.mkdirs()
        return File(dir, "$PDF_NAME.part")
    }

    fun finishPdf(id: Int) {
        val dir = bookDir(id)
        val part = File(dir, "$PDF_NAME.part")
        val dest = File(dir, PDF_NAME)
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) {
            part.copyTo(dest, overwrite = true)
            part.delete()
        }
    }

    fun prepareImage(ebookId: Int, imageId: Int): File {
        val dir = imageDir(ebookId)
        dir.mkdirs()
        return File(dir, "$imageId.part")
    }

    fun finishImage(ebookId: Int, imageId: Int) {
        val dir = imageDir(ebookId)
        val part = File(dir, "$imageId.part")
        val dest = File(dir, imageId.toString())
        if (dest.exists() && dest.length() > 0L && (!part.exists() || part.length() == 0L)) {
            part.delete()
            return
        }
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) {
            part.copyTo(dest, overwrite = true)
            part.delete()
        }
    }

    fun imageAlreadyStored(ebookId: Int, imageId: Int): Boolean =
        imageFile(ebookId, imageId) != null

    fun writeMeta(meta: OfflineEbookMeta) = synchronized(this) {
        val dir = bookDir(meta.id)
        dir.mkdirs()
        val part = File(dir, "meta.json.part")
        part.writeText(json.encodeToString(OfflineEbookMeta.serializer(), meta))
        val dest = File(dir, "meta.json")
        if (dest.exists()) dest.delete()
        if (!part.renameTo(dest)) {
            part.copyTo(dest, overwrite = true)
            part.delete()
        }
    }

    fun writeProgress(id: Int, currentPage: Int, pageCount: Int): OfflineEbookMeta? = synchronized(this) {
        val meta = read(id) ?: return null
        val count = if (pageCount > 0) pageCount else meta.pageCount
        val page = if (count > 0) currentPage.coerceIn(1, count) else currentPage.coerceAtLeast(1)
        val percent = if (count <= 0) 0.0 else (page.toDouble() / count * 100.0).coerceIn(0.0, 100.0)
        val next = meta.copy(currentPage = page, pageCount = count, percentComplete = percent)
        writeMeta(next)
        next
    }

    /** Refresh title and folder from the server without moving the local reading position. */
    fun refreshDetails(ebook: Ebook) = synchronized(this) {
        val meta = read(ebook.id) ?: return
        writeMeta(
            meta.copy(
                title = ebook.title,
                originalFilename = ebook.originalFilename,
                folderId = ebook.folderId,
                fileSizeBytes = if (ebook.fileSizeBytes > 0) ebook.fileSizeBytes else meta.fileSizeBytes,
            ),
        )
    }

    fun delete(id: Int) = synchronized(this) {
        bookDir(id).deleteRecursively()
    }

    private fun isComplete(id: Int): Boolean {
        val meta = readMeta(id) ?: return false
        return if (meta.kind == "album") {
            meta.images.isNotEmpty() && meta.images.all { imageFile(id, it.id) != null }
        } else {
            pdfFile(id) != null
        }
    }

    private fun readMeta(id: Int): OfflineEbookMeta? {
        val file = File(bookDir(id), "meta.json")
        if (!file.isFile) return null
        return runCatching {
            json.decodeFromString(OfflineEbookMeta.serializer(), file.readText())
        }.getOrNull()
    }

    private fun bookDir(id: Int) = File(root, id.toString())

    private fun imageDir(ebookId: Int) = File(bookDir(ebookId), "images")

    private companion object {
        const val PDF_NAME = "book.pdf"
    }
}
