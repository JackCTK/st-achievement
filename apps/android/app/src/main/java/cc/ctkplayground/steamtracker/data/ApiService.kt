package cc.ctkplayground.steamtracker.data

import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface ApiService {
    @POST("auth/register")
    suspend fun register(@Body body: AuthCredentials): AuthSession

    @POST("auth/login")
    suspend fun login(@Body body: AuthCredentials): AuthSession

    @GET("auth/me")
    suspend fun me(): AuthUser

    @POST("auth/steam-id")
    suspend fun linkSteamId(@Body body: SteamIdBody): AuthUserResponse

    @PATCH("auth/config")
    suspend fun updateConfig(@Body body: UpdateConfigBody): ConfigResponse

    @GET("dashboard")
    suspend fun dashboard(): DashboardSummary

    @GET("games")
    suspend fun listGames(): GamesResponse

    @GET("games/search")
    suspend fun searchGames(@Query("q") q: String): SearchGamesResponse

    @POST("games")
    suspend fun addGame(@Body body: AddGameBody): GameResponse

    @DELETE("games/{appId}")
    suspend fun removeGame(@Path("appId") appId: Int): Response<Unit>

    @GET("games/{appId}")
    suspend fun getGame(@Path("appId") appId: Int): GameResponse

    @GET("games/{appId}/achievements")
    suspend fun getAchievements(
        @Path("appId") appId: Int,
        @Query("q") q: String? = null,
        @Query("status") status: String? = null,
        @Query("rare") rare: String? = null,
        @Query("hidden") hidden: String? = null,
    ): AchievementsResponse

    @POST("games/{appId}/sync")
    suspend fun syncGame(@Path("appId") appId: Int): GameResponse

    @POST("games/sync")
    suspend fun startSyncAll(): SyncJobResponse

    @GET("games/sync")
    suspend fun syncAllStatus(): SyncJobResponse

    @GET("ebooks")
    suspend fun listEbooks(@Query("folderId") folderId: String? = null): EbooksResponse

    @GET("ebooks/folders")
    suspend fun listEbookFolders(): EbookFoldersResponse

    @GET("ebooks/{id}")
    suspend fun getEbook(@Path("id") id: Int): EbookResponse

    @GET("ebooks/{id}/images")
    suspend fun listEbookImages(@Path("id") id: Int): EbookImagesResponse

    @PATCH("ebooks/{id}/progress")
    suspend fun updateEbookProgress(
        @Path("id") id: Int,
        @Body body: EbookProgressBody,
    ): EbookResponse

    @PATCH("ebooks/{id}")
    suspend fun updateEbook(
        @Path("id") id: Int,
        @Body body: EbookPatchBody,
    ): EbookResponse

    @DELETE("ebooks/{id}")
    suspend fun deleteEbook(@Path("id") id: Int): Response<Unit>

    @GET("gunpla/kits")
    suspend fun listGunplaKits(): GunplaKitsResponse

    @GET("gunpla/kits/{id}")
    suspend fun getGunplaKit(@Path("id") id: Int): GunplaKitResponse

    @POST("gunpla/kits")
    suspend fun createGunplaKit(@Body body: GunplaKitCreateBody): GunplaKitResponse

    @DELETE("gunpla/kits/{id}")
    suspend fun deleteGunplaKit(@Path("id") id: Int): Response<Unit>

    @POST("gunpla/kits/{id}/runners")
    suspend fun addGunplaRunner(
        @Path("id") kitId: Int,
        @Body body: GunplaRunnerCreateBody,
    ): GunplaRunnerCreateResponse

    @PATCH("gunpla/runners/{id}")
    suspend fun updateGunplaRunner(
        @Path("id") id: Int,
        @Body body: GunplaRunnerPatchBody,
    ): GunplaKitResponse

    @DELETE("gunpla/runners/{id}")
    suspend fun deleteGunplaRunner(@Path("id") id: Int): Response<Unit>

    @POST("gunpla/kits/{id}/sections")
    suspend fun addGunplaSection(
        @Path("id") kitId: Int,
        @Body body: GunplaSectionCreateBody,
    ): GunplaSectionMutationResponse

    @POST("gunpla/sections/{id}/duplicate")
    suspend fun duplicateGunplaSection(
        @Path("id") id: Int,
        @Body body: GunplaSectionDuplicateBody,
    ): GunplaSectionMutationResponse

    @PATCH("gunpla/sections/{id}")
    suspend fun updateGunplaSection(
        @Path("id") id: Int,
        @Body body: GunplaSectionCreateBody,
    ): GunplaKitResponse

    @DELETE("gunpla/sections/{id}")
    suspend fun deleteGunplaSection(@Path("id") id: Int): Response<Unit>

    @POST("gunpla/sections/{id}/link-empty")
    suspend fun linkGunplaEmptyParts(
        @Path("id") sectionId: Int,
        @Body body: GunplaLinkEmptyBody,
    ): GunplaKitResponse

    @PATCH("gunpla/parts/{id}")
    suspend fun updateGunplaPart(
        @Path("id") id: Int,
        @Body body: GunplaPartPatchBody,
    ): GunplaKitResponse

    @PATCH("gunpla/parts/{id}/cut")
    suspend fun setGunplaPartCut(
        @Path("id") id: Int,
        @Body body: GunplaCutBody,
    ): GunplaKitResponse

    @PATCH("gunpla/sections/{id}/runners/{runnerId}/cut")
    suspend fun setGunplaSectionRunnerCut(
        @Path("id") sectionId: Int,
        @Path("runnerId") runnerId: Int,
        @Body body: GunplaCutBody,
    ): GunplaKitResponse
}
