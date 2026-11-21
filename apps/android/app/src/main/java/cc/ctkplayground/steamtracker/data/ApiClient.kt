package cc.ctkplayground.steamtracker.data

import cc.ctkplayground.steamtracker.BuildConfig
import com.jakewharton.retrofit2.converter.kotlinx.serialization.asConverterFactory
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String, val code: String? = null) : Exception(message)

class ApiClient(
    private val tokenStore: TokenStore,
    private val onUnauthorized: suspend () -> Unit,
) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
        encodeDefaults = false
        explicitNulls = false
    }

    @Volatile
    private var cachedToken: String? = null

    suspend fun warmToken() {
        cachedToken = tokenStore.getToken()
    }

    fun updateCachedToken(token: String?) {
        cachedToken = token
    }

    private val authInterceptor = Interceptor { chain ->
        val request = chain.request()
        val token = cachedToken
        val builder = request.newBuilder()
        if (!token.isNullOrBlank()) {
            builder.header("Authorization", "Bearer $token")
        }
        chain.proceed(builder.build())
    }

    private val unauthorizedInterceptor = Interceptor { chain ->
        val response = chain.proceed(chain.request())
        if (response.code == 401) {
            cachedToken = null
        }
        response
    }

    val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(5, TimeUnit.MINUTES)
        .addInterceptor(authInterceptor)
        .addInterceptor(unauthorizedInterceptor)
        .addInterceptor(
            HttpLoggingInterceptor().apply {
                level = HttpLoggingInterceptor.Level.BASIC
            },
        )
        .build()

    private val retrofit = Retrofit.Builder()
        .baseUrl(BuildConfig.API_BASE_URL)
        .client(httpClient)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
        .build()

    val api: ApiService = retrofit.create(ApiService::class.java)

    fun ebookImageUrl(ebookId: Int, imageId: Int): String =
        "${BuildConfig.API_BASE_URL}ebooks/$ebookId/images/$imageId/file"

    suspend fun downloadEbookPdf(ebookId: Int, dest: java.io.File) {
        downloadAuthorized("${BuildConfig.API_BASE_URL}ebooks/$ebookId/file", dest)
    }

    suspend fun downloadAuthorized(url: String, dest: java.io.File) {
        val request = okhttp3.Request.Builder()
            .url(url)
            .get()
            .build()
        try {
            httpClient.newCall(request).execute().use { response ->
                if (response.code == 401) {
                    tokenStore.clear()
                    updateCachedToken(null)
                    onUnauthorized()
                    throw ApiException(401, "Unauthorized")
                }
                if (!response.isSuccessful) {
                    throw ApiException(response.code, response.message.ifBlank { "Download failed" })
                }
                val body = response.body ?: throw ApiException(response.code, "Empty file")
                dest.parentFile?.mkdirs()
                body.byteStream().use { input ->
                    dest.outputStream().use { output -> input.copyTo(output) }
                }
            }
        } catch (e: ApiException) {
            throw e
        } catch (e: Exception) {
            throw ApiException(0, e.message ?: "Download failed")
        }
    }

    suspend fun <T> call(block: suspend ApiService.() -> T): T {
        try {
            return api.block()
        } catch (e: HttpException) {
            // A failed login/register returns 401 for bad credentials. That is not an expired session.
            val path = e.response()?.raw()?.request?.url?.encodedPath.orEmpty()
            val credentialAttempt = path.endsWith("/auth/login") || path.endsWith("/auth/register")
            if (e.code() == 401 && !credentialAttempt) {
                tokenStore.clear()
                updateCachedToken(null)
                onUnauthorized()
            }
            val raw = e.response()?.errorBody()?.string()
            val parsed = raw?.let {
                runCatching { json.decodeFromString(ErrorBody.serializer(), it) }.getOrNull()
            }
            val message = buildString {
                append(parsed?.error ?: e.message())
                if (!parsed?.detail.isNullOrBlank()) {
                    append(": ")
                    append(parsed?.detail)
                }
            }
            throw ApiException(e.code(), message, parsed?.code)
        } catch (e: IOException) {
            throw ApiException(0, e.message ?: "Network error", "network")
        }
    }
}
