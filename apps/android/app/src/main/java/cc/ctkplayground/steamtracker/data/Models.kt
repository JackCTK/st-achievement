package cc.ctkplayground.steamtracker.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull

@Serializable
data class UserConfig(
    val locale: String = "en",
    val theme: String = "system",
)

@Serializable
data class AuthUser(
    val id: Int,
    val username: String,
    val steamId: String? = null,
    val personaName: String = "",
    val avatarUrl: String = "",
    val config: UserConfig = UserConfig(),
)

@Serializable
data class AuthSession(
    val token: String,
    val user: AuthUser,
)

@Serializable
data class AuthUserResponse(
    val user: AuthUser,
)

@Serializable
data class AuthCredentials(
    val username: String,
    val password: String,
    val locale: String? = null,
)

@Serializable
data class UpdateConfigBody(
    val locale: String? = null,
    val theme: String? = null,
)

@Serializable
data class ConfigResponse(
    val config: UserConfig,
)

@Serializable
data class SteamIdBody(
    val steamId: String,
)

@Serializable
data class ErrorBody(
    val error: String? = null,
    val detail: String? = null,
    val code: String? = null,
)

@Serializable
data class TrackedGame(
    val id: Int,
    val userId: Int,
    val appId: Int,
    val name: String,
    val headerImage: String = "",
    val playtimeMinutes: Int = 0,
    val lastPlayedAt: String? = null,
    val achievementsUnlocked: Int = 0,
    val achievementsTotal: Int = 0,
    val completionPercent: JsonElement = JsonPrimitive("0"),
    val syncedAt: String? = null,
    val createdAt: String? = null,
) {
    val completion: Double
        get() = when (completionPercent) {
            is JsonPrimitive -> completionPercent.doubleOrNull
                ?: completionPercent.content.toDoubleOrNull()
                ?: 0.0
            else -> 0.0
        }
}

@Serializable
data class GamesResponse(
    val games: List<TrackedGame>,
)

@Serializable
data class SyncJob(
    val status: String,
    val error: String = "",
    val done: Int = 0,
    val total: Int = 0,
    val games: List<TrackedGame>? = null,
)

@Serializable
data class SyncJobResponse(
    val job: SyncJob,
)

@Serializable
data class GameResponse(
    val game: TrackedGame,
)

@Serializable
data class AddGameBody(
    val appId: Int,
)

@Serializable
data class OwnedGameSearchResult(
    val appId: Int,
    val name: String,
    val playtimeMinutes: Int = 0,
    val lastPlayedAt: String? = null,
    val imgIconUrl: String = "",
)

@Serializable
data class SearchGamesResponse(
    val results: List<OwnedGameSearchResult>,
)

@Serializable
data class DashboardSummary(
    val trackedCount: Int,
    val achievementsUnlocked: Int,
    val achievementsTotal: Int,
    val completionPercent: Double,
    val recentlyPlayed: List<TrackedGame> = emptyList(),
    val nearComplete: List<TrackedGame> = emptyList(),
    val games: List<TrackedGame> = emptyList(),
)

@Serializable
data class AchievementItem(
    val apiName: String,
    val displayName: String = "",
    val description: String = "",
    val iconUrl: String = "",
    val iconGrayUrl: String = "",
    val hidden: Boolean = false,
    val globalPercent: Double? = null,
    val unlocked: Boolean = false,
    val unlockTime: String? = null,
    val manualOverride: Boolean = false,
    val icon: String = "",
)

@Serializable
data class AchievementsResponse(
    val appId: Int,
    val rareThreshold: Double = 10.0,
    val achievements: List<AchievementItem> = emptyList(),
)

fun AchievementItem.displayIcon(): String =
    if (unlocked) {
        icon.ifBlank { iconUrl }
    } else {
        iconGrayUrl.ifBlank { icon.ifBlank { iconUrl } }
    }

@Serializable
data class Ebook(
    val id: Int,
    val userId: Int,
    val folderId: Int? = null,
    val title: String = "",
    val originalFilename: String = "",
    val mimeType: String = "",
    val kind: String = "pdf",
    val fileSizeBytes: Long = 0,
    val pageCount: Int = 0,
    val currentPage: Int = 1,
    val percentComplete: Double = 0.0,
    val isRead: Boolean = false,
    val lastReadAt: String? = null,
    val createdAt: String? = null,
) {
    val isAlbum: Boolean get() = kind == "album"
}

@Serializable
data class EbookPatchBody(
    val isRead: Boolean? = null,
    val title: String? = null,
    val folderId: Int? = null,
)

@Serializable
data class EbooksResponse(
    val ebooks: List<Ebook>,
)

@Serializable
data class EbookResponse(
    val ebook: Ebook,
)

@Serializable
data class EbookFolder(
    val id: Int,
    val userId: Int,
    val name: String,
    val sortOrder: Int = 0,
    val ebookCount: Int = 0,
    val createdAt: String? = null,
)

@Serializable
data class EbookFoldersResponse(
    val folders: List<EbookFolder>,
    val totalCount: Int = 0,
    val unfiledCount: Int = 0,
)

@Serializable
data class EbookImage(
    val id: Int,
    val sortOrder: Int = 0,
    val originalFilename: String = "",
    val mimeType: String = "",
    val fileSizeBytes: Long = 0,
)

@Serializable
data class EbookImagesResponse(
    val images: List<EbookImage>,
)

@Serializable
data class EbookProgressBody(
    val currentPage: Int,
    val pageCount: Int? = null,
)

@Serializable
data class GunplaRunner(
    val id: Int,
    val kitId: Int,
    val code: String,
    val colors: String = "",
    val plateCount: Int = 1,
    val pieceCountEstimate: Int = 0,
    val partCount: Int = 0,
    val linkedCount: Int = 0,
    val sortOrder: Int = 0,
    val createdAt: String? = null,
)

@Serializable
data class GunplaPart(
    val id: Int,
    val kitId: Int,
    val runnerId: Int,
    val sectionIds: List<Int> = emptyList(),
    val sectionNames: List<String> = emptyList(),
    val partNumber: String,
    val runnerCode: String = "",
    val runnerColors: String = "",
    val label: String = "",
    val isCut: Boolean = false,
    val cutAt: String? = null,
    val createdAt: String? = null,
)

@Serializable
data class GunplaSection(
    val id: Int,
    val kitId: Int,
    val name: String,
    val platesSelected: Boolean = false,
    val sortOrder: Int = 0,
    val createdAt: String? = null,
    val partCount: Int = 0,
    val cutCount: Int = 0,
    val isComplete: Boolean = false,
    val runnerCodes: List<String> = emptyList(),
    val parts: List<GunplaPart> = emptyList(),
)

@Serializable
data class GunplaKitSummary(
    val id: Int,
    val userId: Int,
    val name: String,
    val notes: String = "",
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val partCount: Int = 0,
    val cutCount: Int = 0,
    val sectionCount: Int = 0,
    val completeSectionCount: Int = 0,
)

@Serializable
data class GunplaKitDetail(
    val id: Int,
    val userId: Int,
    val name: String,
    val notes: String = "",
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val partCount: Int = 0,
    val cutCount: Int = 0,
    val sectionCount: Int = 0,
    val completeSectionCount: Int = 0,
    val runners: List<GunplaRunner> = emptyList(),
    val sections: List<GunplaSection> = emptyList(),
    val parts: List<GunplaPart> = emptyList(),
)

@Serializable
data class GunplaKitsResponse(
    val kits: List<GunplaKitSummary> = emptyList(),
)

@Serializable
data class GunplaKitResponse(
    val kit: GunplaKitDetail,
)

@Serializable
data class GunplaKitCreateBody(
    val name: String,
    val notes: String? = null,
    val seedDefaultSections: Boolean = true,
    val sectionNames: List<String>? = null,
)

@Serializable
data class GunplaRunnerCreateBody(
    val code: String,
    val colors: String? = null,
    val plateCount: Int? = null,
    val pieceCountEstimate: Int? = null,
)

@Serializable
data class GunplaRunnerPatchBody(
    val code: String? = null,
    val colors: String? = null,
    val plateCount: Int? = null,
    val pieceCountEstimate: Int? = null,
)

@Serializable
data class GunplaRunnerCreateResponse(
    val runner: GunplaRunner,
    val kit: GunplaKitDetail,
)

@Serializable
data class GunplaSectionCreateBody(
    val name: String,
)

@Serializable
data class GunplaSectionPatchBody(
    val name: String? = null,
    val platesSelected: Boolean? = null,
)

@Serializable
data class GunplaSectionDuplicateBody(
    val name: String? = null,
)

@Serializable
data class GunplaSectionMutationResponse(
    val kit: GunplaKitDetail,
    val sectionId: Int? = null,
)

@Serializable
data class GunplaLinkEmptyBody(
    val runnerId: Int,
)

@Serializable
data class GunplaPartPatchBody(
    val partNumber: String? = null,
    val linkSectionId: Int? = null,
    val unlinkSectionId: Int? = null,
)

@Serializable
data class GunplaCutBody(
    val isCut: Boolean,
)
