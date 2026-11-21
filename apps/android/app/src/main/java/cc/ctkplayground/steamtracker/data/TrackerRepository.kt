package cc.ctkplayground.steamtracker.data

import kotlinx.coroutines.delay

class TrackerRepository(
    private val client: ApiClient,
    private val tokenStore: TokenStore,
    private val localeStore: LocaleStore,
    private val themeStore: ThemeStore,
) {
    suspend fun bootstrap(): AuthUser? {
        client.warmToken()
        localeStore.applyAppLocale(localeStore.getLocale())
        val token = tokenStore.getToken() ?: return null
        client.updateCachedToken(token)
        return try {
            val user = client.call { me() }
            syncPrefsFromUser(user)
            user
        } catch (_: ApiException) {
            null
        }
    }

    suspend fun login(username: String, password: String): AuthUser {
        val session = client.call { login(AuthCredentials(username, password)) }
        tokenStore.setToken(session.token)
        client.updateCachedToken(session.token)
        syncPrefsFromUser(session.user)
        return session.user
    }

    suspend fun register(username: String, password: String): AuthUser {
        val locale = localeStore.getLocale()
        val session = client.call {
            register(AuthCredentials(username, password, locale = locale))
        }
        tokenStore.setToken(session.token)
        client.updateCachedToken(session.token)
        syncPrefsFromUser(session.user)
        return session.user
    }

    suspend fun logout() {
        tokenStore.clear()
        client.updateCachedToken(null)
    }

    suspend fun linkSteam(steamId: String): AuthUser {
        val user = client.call { linkSteamId(SteamIdBody(steamId)).user }
        syncPrefsFromUser(user)
        return user
    }

    suspend fun updateLocale(locale: String): UserConfig {
        // Persist + sync only. Caller applies locale after UI feedback (avoids losing toasts).
        // Never touch theme here — that was resetting the theme toggle to Auto.
        val config = client.call { updateConfig(UpdateConfigBody(locale = locale)).config }
        localeStore.persistLocale(config.locale)
        return config
    }

    fun applyLocale(locale: String) {
        localeStore.applyAppLocale(locale)
    }

    suspend fun updateTheme(theme: String): UserConfig {
        // Apply theme locally first. Do not re-apply locale (avoids Activity recreate).
        themeStore.setTheme(theme)
        val config = client.call { updateConfig(UpdateConfigBody(theme = theme)).config }
        themeStore.setTheme(config.theme)
        return config
    }

    suspend fun currentLocale(): String = localeStore.getLocale()

    suspend fun currentTheme(): String = themeStore.getTheme()

    fun themeFlow() = themeStore.themeFlow

    private suspend fun syncPrefsFromUser(user: AuthUser) {
        localeStore.persistLocale(user.config.locale)
        localeStore.applyAppLocale(user.config.locale)
        themeStore.setTheme(user.config.theme)
    }

    suspend fun dashboard(): DashboardSummary = client.call { dashboard() }

    suspend fun listGames(): List<TrackedGame> = client.call { listGames().games }

    suspend fun searchGames(q: String): List<OwnedGameSearchResult> =
        client.call { searchGames(q).results }

    suspend fun addGame(appId: Int): TrackedGame =
        client.call { addGame(AddGameBody(appId)).game }

    suspend fun removeGame(appId: Int) {
        client.call { removeGame(appId) }
    }

    suspend fun getGame(appId: Int): TrackedGame =
        client.call { getGame(appId).game }

    suspend fun getAchievements(
        appId: Int,
        q: String? = null,
        status: String? = null,
        rare: Boolean = false,
        hidden: Boolean = false,
    ): AchievementsResponse = client.call {
        getAchievements(
            appId = appId,
            q = q?.takeIf { it.isNotBlank() },
            status = status,
            rare = if (rare) "true" else null,
            hidden = if (hidden) "true" else null,
        )
    }

    suspend fun syncGame(appId: Int): TrackedGame =
        client.call { syncGame(appId).game }

    suspend fun syncAll(): List<TrackedGame> {
        client.call { startSyncAll() }
        repeat(240) {
            delay(1_500)
            val job = client.call { syncAllStatus() }.job
            when (job.status) {
                "ready" -> return job.games.orEmpty()
                "failed" -> throw ApiException(
                    502,
                    job.error.ifBlank { "Sync failed" },
                )
                "idle" -> throw ApiException(502, "Sync job missing")
                else -> Unit // running
            }
        }
        throw ApiException(504, "Sync timed out")
    }

    suspend fun listEbooks(folderId: String? = null): List<Ebook> =
        client.call { listEbooks(folderId).ebooks }

    suspend fun listEbookFolders(): EbookFoldersResponse =
        client.call { listEbookFolders() }

    suspend fun getEbook(id: Int): Ebook =
        client.call { getEbook(id).ebook }

    suspend fun listEbookImages(id: Int): List<EbookImage> =
        client.call { listEbookImages(id).images }

    suspend fun updateEbookProgress(id: Int, currentPage: Int, pageCount: Int? = null): Ebook =
        client.call {
            updateEbookProgress(id, EbookProgressBody(currentPage, pageCount)).ebook
        }

    suspend fun markEbookRead(id: Int, isRead: Boolean): Ebook =
        client.call {
            updateEbook(id, EbookPatchBody(isRead = isRead)).ebook
        }

    suspend fun downloadEbookPdf(id: Int, dest: java.io.File) {
        client.downloadEbookPdf(id, dest)
    }

    suspend fun deleteEbook(id: Int) {
        client.call { deleteEbook(id) }
    }

    fun clearEbookPdfCache(cacheDir: java.io.File, id: Int) {
        java.io.File(cacheDir, "ebooks/$id.pdf").delete()
    }

    fun ebookImageUrl(ebookId: Int, imageId: Int): String =
        client.ebookImageUrl(ebookId, imageId)

    suspend fun listGunplaKits(): List<GunplaKitSummary> =
        client.call { listGunplaKits().kits }

    suspend fun getGunplaKit(id: Int): GunplaKitDetail =
        client.call { getGunplaKit(id).kit }

    suspend fun createGunplaKit(
        name: String,
        sectionNames: List<String>? = null,
    ): GunplaKitDetail =
        client.call {
            createGunplaKit(
                GunplaKitCreateBody(
                    name = name,
                    seedDefaultSections = true,
                    sectionNames = sectionNames,
                ),
            ).kit
        }

    suspend fun deleteGunplaKit(id: Int) {
        client.call { deleteGunplaKit(id) }
    }

    suspend fun addGunplaRunner(
        kitId: Int,
        code: String,
        colors: String = "",
        plateCount: Int = 1,
        pieceCountEstimate: Int = 0,
    ): GunplaKitDetail =
        client.call {
            addGunplaRunner(
                kitId,
                GunplaRunnerCreateBody(
                    code = code,
                    colors = colors.takeIf { it.isNotBlank() },
                    plateCount = plateCount,
                    pieceCountEstimate = pieceCountEstimate,
                ),
            ).kit
        }

    suspend fun updateGunplaRunner(
        id: Int,
        code: String? = null,
        colors: String? = null,
        plateCount: Int? = null,
        pieceCountEstimate: Int? = null,
    ): GunplaKitDetail =
        client.call {
            updateGunplaRunner(
                id,
                GunplaRunnerPatchBody(
                    code = code,
                    colors = colors,
                    plateCount = plateCount,
                    pieceCountEstimate = pieceCountEstimate,
                ),
            ).kit
        }

    suspend fun deleteGunplaRunner(id: Int) {
        client.call { deleteGunplaRunner(id) }
    }

    suspend fun addGunplaSection(kitId: Int, name: String): GunplaKitDetail =
        client.call { addGunplaSection(kitId, GunplaSectionCreateBody(name)).kit }

    suspend fun duplicateGunplaSection(id: Int, name: String): GunplaKitDetail =
        client.call {
            duplicateGunplaSection(id, GunplaSectionDuplicateBody(name)).kit
        }

    suspend fun setGunplaSectionPlatesSelected(id: Int, platesSelected: Boolean): GunplaKitDetail =
        client.call {
            updateGunplaSection(id, GunplaSectionPatchBody(platesSelected = platesSelected)).kit
        }

    suspend fun deleteGunplaSection(id: Int) {
        client.call { deleteGunplaSection(id) }
    }

    suspend fun linkGunplaEmptyParts(sectionId: Int, runnerId: Int): GunplaKitDetail =
        client.call {
            linkGunplaEmptyParts(sectionId, GunplaLinkEmptyBody(runnerId)).kit
        }

    suspend fun updateGunplaPart(
        id: Int,
        linkSectionId: Int? = null,
        unlinkSectionId: Int? = null,
    ): GunplaKitDetail =
        client.call {
            updateGunplaPart(
                id,
                GunplaPartPatchBody(
                    linkSectionId = linkSectionId,
                    unlinkSectionId = unlinkSectionId,
                ),
            ).kit
        }

    suspend fun setGunplaPartCut(id: Int, isCut: Boolean): GunplaKitDetail =
        client.call { setGunplaPartCut(id, GunplaCutBody(isCut)).kit }

    suspend fun setGunplaSectionRunnerCut(
        sectionId: Int,
        runnerId: Int,
        isCut: Boolean,
    ): GunplaKitDetail =
        client.call {
            setGunplaSectionRunnerCut(sectionId, runnerId, GunplaCutBody(isCut)).kit
        }

    fun httpClient() = client.httpClient
}
