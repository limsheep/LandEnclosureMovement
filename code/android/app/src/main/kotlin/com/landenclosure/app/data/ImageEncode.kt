package com.landenclosure.app.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.max

/**
 * 反馈截图压缩：与鸿蒙端一致——长边压到 1280、JPEG 质量 80，最多 3 张。
 * 服务端限制单张 2 MB，压缩后仍超限时逐级降质量。
 */
object ImageEncode {

    const val MAX_IMAGES = 3
    const val MAX_SIDE = 1280
    const val QUALITY = 80
    const val MAX_BYTES = 2 * 1024 * 1024
    const val AVATAR_SIDE = 512
    const val AVATAR_QUALITY = 88

    /** 读相册里的图并压成 JPEG base64；读不出来返回 null。 */
    fun encode(context: Context, uri: Uri): FeedbackImagePayload? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
        val options = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, options)
            }
        }.getOrNull() ?: return null

        val longSide = max(decoded.width, decoded.height)
        val scaled = if (longSide > MAX_SIDE) {
            val ratio = MAX_SIDE.toFloat() / longSide
            val width = (decoded.width * ratio).toInt().coerceAtLeast(1)
            val height = (decoded.height * ratio).toInt().coerceAtLeast(1)
            Bitmap.createScaledBitmap(decoded, width, height, true)
        } else {
            decoded
        }

        var quality = QUALITY
        var bytes: ByteArray
        while (true) {
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, quality, out)
            bytes = out.toByteArray()
            if (bytes.size <= MAX_BYTES || quality <= 40) break
            quality -= 15
        }
        if (scaled !== decoded) scaled.recycle()
        decoded.recycle()
        if (bytes.size > MAX_BYTES) return null
        return FeedbackImagePayload("image/jpeg", Base64.encodeToString(bytes, Base64.NO_WRAP))
    }

    /**
     * 头像：512 长边、JPEG 88 就够清楚（端上只按 58dp 显示），一张大约几十 KB，
     * 传上去也不占服务端多少空间。
     */
    fun encodeAvatar(context: Context, uri: Uri): Pair<String, String>? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sample = 1
        while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= AVATAR_SIDE) sample *= 2
        val options = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = runCatching {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, options)
            }
        }.getOrNull() ?: return null

        val longSide = max(decoded.width, decoded.height)
        val scaled = if (longSide > AVATAR_SIDE) {
            val ratio = AVATAR_SIDE.toFloat() / longSide
            val width = (decoded.width * ratio).toInt().coerceAtLeast(1)
            val height = (decoded.height * ratio).toInt().coerceAtLeast(1)
            Bitmap.createScaledBitmap(decoded, width, height, true)
        } else {
            decoded
        }
        val out = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, AVATAR_QUALITY, out)
        if (scaled !== decoded) scaled.recycle()
        decoded.recycle()
        val bytes = out.toByteArray()
        if (bytes.size > MAX_BYTES) return null
        return Base64.encodeToString(bytes, Base64.NO_WRAP) to "image/jpeg"
    }
}
