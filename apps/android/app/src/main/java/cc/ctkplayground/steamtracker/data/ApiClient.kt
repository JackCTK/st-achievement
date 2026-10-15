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

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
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
        .client(client)
        .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
        .build()

    val api: ApiService = retrofit.create(ApiService::class.java)

    suspend fun <T> call(block: suspend ApiService.() -> T): T {
        try {
            return api.block()
        } catch (e: HttpException) {
            if (e.code() == 401) {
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
        }
    }
}
