package com.example.data

import com.google.android.gms.tasks.Tasks
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.util.concurrent.TimeUnit

class FirebaseBearerAuthInterceptor(
    private val auth: FirebaseAuth = Firebase.auth
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val token = fetchIdToken(forceRefresh = false)

        val authedRequest = if (!token.isNullOrBlank()) {
            original.newBuilder()
                .header("Authorization", "Bearer $token")
                .header("Accept", "application/json")
                .build()
        } else {
            original
        }

        val response = chain.proceed(authedRequest)
        if (response.code == 401 && auth.currentUser != null) {
            response.close()
            val refreshed = fetchIdToken(forceRefresh = true)
            if (!refreshed.isNullOrBlank()) {
                val retried = original.newBuilder()
                    .header("Authorization", "Bearer $refreshed")
                    .header("Accept", "application/json")
                    .build()
                return chain.proceed(retried)
            }
        }
        return response
    }

    private fun fetchIdToken(forceRefresh: Boolean): String? {
        val user = auth.currentUser ?: return null
        return runCatching {
            Tasks.await(user.getIdToken(forceRefresh)).token
        }.getOrNull()
    }
}

object WebApiClient {

    /**
     * Web projesinin Cloud Run backend adresi (/api/ ile biter).
     * Yayinlanan production Cloud Run URL'si degistiginde burayi guncelleyin.
     */
    const val DEFAULT_BASE_URL =
        "https://ais-pre-j6tjm6gg6rdcvjwxe2tgze-242339952241.europe-west3.run.app/api/"

    fun create(
        baseUrl: String = DEFAULT_BASE_URL,
        auth: FirebaseAuth = Firebase.auth
    ): WebApiService {
        val normalizedUrl = if (baseUrl.endsWith("/")) baseUrl else "$baseUrl/"

        val client = OkHttpClient.Builder()
            .addInterceptor(FirebaseBearerAuthInterceptor(auth))
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        return Retrofit.Builder()
            .baseUrl(normalizedUrl)
            .client(client)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(WebApiService::class.java)
    }
}
