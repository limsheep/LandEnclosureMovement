package com.landenclosure.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

/** 运动层。三层完全隔离，任何统计都不得跨层聚合。 */
enum class Sport(val wire: String, val label: String) {
    Run("run", "跑步"),
    Ride("ride", "骑行"),
    Walk("walk", "步行");

    companion object {
        fun from(wire: String?): Sport = entries.firstOrNull { it.wire == wire } ?: Run
    }
}

/** 结算结果。pending / offline 只由客户端使用。 */
enum class TerritoryResult(val wire: String) {
    Pending("pending"),
    Granted("granted"),
    Open("open"),
    TooShort("too_short"),
    Speed("speed"),
    TooBig("too_big"),
    TooSmall("too_small"),
    Rejected("rejected"),
    Offline("offline");

    companion object {
        fun from(wire: String?): TerritoryResult =
            entries.firstOrNull { it.wire == wire } ?: Pending
    }
}

data class GeoPoint(val lat: Double, val lng: Double)

@Serializable
data class User(
    val id: String = "",
    val nickname: String = "",
    val shortCode: String = "",
    val avatarUrl: String? = null,
    val createdAt: String = ""
)

@Serializable
data class LayerSummary(
    val sport: String = "run",
    val areaM2: Double = 0.0,
    val territoryCount: Int = 0,
    val gainedTotalM2: Double = 0.0,
    val lostTotalM2: Double = 0.0,
    val sessionCount: Int = 0,
    val closedCount: Int = 0,
    val distanceM: Double = 0.0,
    val durationS: Double = 0.0
)

@Serializable
data class LayerSet(
    val run: LayerSummary = LayerSummary(sport = "run"),
    val ride: LayerSummary = LayerSummary(sport = "ride"),
    val walk: LayerSummary = LayerSummary(sport = "walk")
) {
    fun of(sport: Sport): LayerSummary = when (sport) {
        Sport.Run -> run
        Sport.Ride -> ride
        Sport.Walk -> walk
    }
}

@Serializable
data class MeResponse(
    val user: User = User(),
    val layers: LayerSet = LayerSet(),
    val city: String? = null
)

@Serializable
data class Geometry(
    val type: String = "MultiPolygon",
    val coordinates: JsonElement
) {
    /** 统一解析为「多边形 → 环 → 点」；Polygon 与 MultiPolygon 都接受。 */
    fun polygons(): List<List<List<GeoPoint>>> {
        val rings = mutableListOf<List<List<GeoPoint>>>()
        return try {
            when (type) {
                "Polygon" -> rings.add(parsePolygon(coordinates))
                "MultiPolygon" -> coordinates.jsonArray.forEach { rings.add(parsePolygon(it)) }
                else -> Unit
            }
            rings
        } catch (error: Exception) {
            emptyList()
        }
    }

    private fun parsePolygon(element: JsonElement): List<List<GeoPoint>> =
        element.jsonArray.map { ring -> parseRing(ring) }

    private fun parseRing(element: JsonElement): List<GeoPoint> =
        element.jsonArray.mapNotNull { pair ->
            val coords = pair.jsonArray
            if (coords.size < 2) null
            else GeoPoint(
                lat = coords[1].jsonPrimitive.content.toDoubleOrNull() ?: return@mapNotNull null,
                lng = coords[0].jsonPrimitive.content.toDoubleOrNull() ?: return@mapNotNull null
            )
        }
}

@Serializable
data class LineageEvent(
    val at: String = "",
    val type: String = "",
    val from: String = "",
    val to: String = "",
    val areaM2: Double = 0.0,
    val userId: String? = null,
    val fromUserId: String? = null,
    val toUserId: String? = null,
    val nickname: String = "",
    val fromNickname: String = "",
    val toNickname: String = ""
) {
    fun title(): String = when (type) {
        "created" -> "第一次落印"
        "transferred" -> "整块划转，换了主人"
        "absorbed" -> "并入了一块更早的领地"
        "renamed" -> "改名：${from.takeIf { it.isNotBlank() } ?: "未命名"} → $to"
        "emblem_changed" -> "换了一枚徽记"
        else -> "领地发生变化"
    }

    fun detail(): String = when {
        type == "absorbed" && areaM2 > 0 -> "吸收面积 ${formatArea(areaM2)}"
        type == "transferred" && areaM2 > 0 -> "划转面积 ${formatArea(areaM2)}"
        else -> ""
    }

    /** 编年史里的「谁」：划转前后主人 / 创建者 / 改名者 / 换徽记者。 */
    fun actor(): String = when (type) {
        "transferred" -> "${fromNickname.ifBlank { "前主人" }} → ${toNickname.ifBlank { "新主人" }}"
        "absorbed" -> if (nickname.isNotBlank()) "原主人 $nickname" else ""
        "created" -> if (nickname.isNotBlank()) "由 $nickname 落印" else ""
        else -> if (nickname.isNotBlank()) "由 $nickname" else ""
    }
}

@Serializable
data class Territory(
    val id: String = "",
    val sport: String = "run",
    val owner: User = User(),
    val areaM2: Double = 0.0,
    val geometry: Geometry? = null,
    val acquiredAt: String = "",
    val updatedAt: String = "",
    val name: String? = null,
    val emblem: String? = null,
    val lineageId: String? = null,
    val revision: Int = 1,
    val lineageEvents: List<LineageEvent> = emptyList()
)

@Serializable
data class TerritoryListResponse(
    val sport: String = "run",
    val territories: List<Territory> = emptyList(),
    val truncated: Boolean = false
)

@Serializable
data class SessionSummary(
    val id: String = "",
    val sport: String = "run",
    val status: String = "finished",
    val startedAt: String = "",
    val endedAt: String? = null,
    val distanceM: Double = 0.0,
    val durationS: Double = 0.0,
    val movingDurationS: Double = 0.0,
    val avgPaceSecPerKm: Double? = null,
    val avgSpeedKmh: Double? = null,
    val result: String = "pending",
    val netGainM2: Double = 0.0,
    val gainedFromOthersM2: Double = 0.0,
    val grantedAreaM2: Double = 0.0,
    val reason: String? = null,
    /** 这块记录圈出的领地 id（结算时写下），记录详情据此直接开战报卡。 */
    val territoryId: String? = null,
    val pendingSync: Boolean = false
) {
    val sportValue: Sport get() = Sport.from(sport)
    val resultValue: TerritoryResult get() = TerritoryResult.from(result)
}

@Serializable
data class SessionListResponse(
    val sessions: List<SessionSummary> = emptyList(),
    val hasMore: Boolean = false,
    val nextBefore: String? = null
)

@Serializable
data class TrackPoint(
    val seq: Int,
    val lat: Double,
    val lng: Double,
    val altitude: Double? = null,
    val accuracy: Double = 0.0,
    val speed: Double = 0.0,
    val t: String
) {
    fun geo(): GeoPoint = GeoPoint(lat, lng)
}

@Serializable
data class SessionDetailResponse(
    val session: SessionSummary = SessionSummary(),
    val points: List<TrackPoint> = emptyList()
)

@Serializable
data class SessionCreateResponse(val session: SessionSummary = SessionSummary())

/** `GET /territories/:id` 与改名 / 换徽记都包一层 `{ territory: ... }`。 */
@Serializable
data class TerritoryEnvelope(val territory: Territory = Territory())


@Serializable
data class FinishResponse(
    val session: SessionSummary = SessionSummary(),
    val result: String = "pending",
    val grantedAreaM2: Double = 0.0,
    val netGainM2: Double = 0.0,
    val gainedFromOthersM2: Double = 0.0,
    val transferredWholeCount: Int = 0,
    val layerTotalM2: Double = 0.0,
    val geometry: Geometry? = null,
    val reason: String? = null
)

@Serializable
data class LedgerEntry(
    val id: String = "",
    val sport: String = "run",
    val event: String = "gain",
    val areaM2: Double = 0.0,
    val counterPartyNickname: String? = null,
    val sessionId: String? = null,
    val occurredAt: String = ""
)

@Serializable
data class NotificationItem(
    val id: String = "",
    val sport: String = "run",
    val event: String = "partial_lost",
    val areaM2: Double = 0.0,
    val counterPartyNickname: String = "",
    val territoryId: String? = null,
    val bbox: List<Double>? = null,
    val read: Boolean = false,
    val occurredAt: String = ""
)

@Serializable
data class LeaderboardEntry(
    val rank: Int = 0,
    val user: User = User(),
    val areaM2: Double = 0.0
)

@Serializable
data class LeaderboardResponse(
    val sport: String = "run",
    val scope: String = "national",
    val city: String? = null,
    val entries: List<LeaderboardEntry> = emptyList(),
    val me: LeaderboardEntry? = null
)

@Serializable
data class Stamp(val id: String = "", val name: String = "", val description: String = "", val earned: Boolean = false)

@Serializable
data class PassportResponse(
    val title: String = "",
    val earnedCount: Int = 0,
    val total: Int = 0,
    val stamps: List<Stamp> = emptyList()
)

@Serializable
data class SeasonResponse(
    val sport: String = "run",
    val weekId: String = "",
    val startAt: String = "",
    val endAt: String = "",
    val points: Int = 0,
    val nationalRank: Int? = null,
    val cityRank: Int? = null,
    val city: String? = null,
    /** 服务端给的是门槛数字数组，例如 [200, 600, 1200, 2000]。 */
    val milestones: List<Int> = emptyList(),
    val claimedRewards: List<Int> = emptyList()
) {
    fun claimed(threshold: Int): Boolean = claimedRewards.contains(threshold)
}

@Serializable
data class Bounty(
    val id: String = "",
    val title: String = "",
    val progress: Double = 0.0,
    val target: Double = 0.0,
    val points: Int = 0,
    val completed: Boolean = false
)

@Serializable
data class BountyResponse(
    val dayKey: String = "",
    val awarded: Int = 0,
    val bounties: List<Bounty> = emptyList()
)

@Serializable
data class Opponent(
    val user: User = User(),
    val areaM2: Double = 0.0,
    val diffM2: Double = 0.0,
    val bbox: List<Double>? = null
)

@Serializable
data class OpponentResponse(val opponents: List<Opponent> = emptyList())

@Serializable
data class ChangeItem(
    val type: String = "gain",
    val areaM2: Double = 0.0,
    val bbox: List<Double>? = null,
    val at: String = "",
    val user: User? = null
)

@Serializable
data class ChangeResponse(val items: List<ChangeItem> = emptyList())

@Serializable
data class FeedbackItem(
    val id: String = "",
    val type: String = "issue",
    val category: String = "",
    val content: String = "",
    val status: String = "open",
    val reply: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    val hasLogs: Boolean = false,
    val imageCount: Int = 0
)

@Serializable
data class FeedbackListResponse(val items: List<FeedbackItem> = emptyList())

/** 反馈截图：压缩后的 base64 与 MIME，服务端只接受 jpg / png / webp。 */
data class FeedbackImagePayload(val mimeType: String, val data: String)

@Serializable
data class FeedbackDetailResponse(val feedback: FeedbackItem = FeedbackItem())

@Serializable
data class VersionInfo(
    val versionName: String = "",
    val versionCode: Int = 0,
    val buildNumber: Int = 0,
    val updatedAt: String = ""
)

@Serializable
data class AuthResponse(val token: String = "", val user: User = User())
