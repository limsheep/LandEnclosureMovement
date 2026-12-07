package com.landenclosure.app.data

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val zone: ZoneId get() = ZoneId.systemDefault()

private val dayFormatter = DateTimeFormatter.ofPattern("M月d日", Locale.CHINA)
private val clockFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.CHINA)
private val fullFormatter = DateTimeFormatter.ofPattern("yyyy年M月d日 HH:mm", Locale.CHINA)

fun parseInstant(iso: String?): Instant? {
    if (iso.isNullOrBlank()) return null
    return runCatching { Instant.parse(iso) }.getOrNull()
}

fun formatDay(iso: String?): String {
    val instant = parseInstant(iso) ?: return "—"
    return dayFormatter.format(instant.atZone(zone))
}

fun formatClock(iso: String?): String {
    val instant = parseInstant(iso) ?: return "—"
    return clockFormatter.format(instant.atZone(zone))
}

fun formatDateTime(iso: String?): String {
    val instant = parseInstant(iso) ?: return "—"
    return fullFormatter.format(instant.atZone(zone))
}

fun formatWeekRange(startIso: String?, endIso: String?): String {
    val start = parseInstant(startIso) ?: return "—"
    val end = parseInstant(endIso) ?: return "—"
    val startText = dayFormatter.format(start.atZone(zone))
    val endText = dayFormatter.format(end.atZone(zone))
    return "$startText – $endText"
}
