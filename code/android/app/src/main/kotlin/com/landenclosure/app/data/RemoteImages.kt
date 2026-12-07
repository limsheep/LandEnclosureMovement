package com.landenclosure.app.data

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * 头像这类小图的加载与内存缓存。
 *
 * 项目里本来就有 OkHttp，够用就不额外引图片库：一张头像最多几 MB 的字节，
 * 解码后按 LruCache 计（32 MB 大约能放四十来张 512px 的头像，排行榜一屏足够）。
 * 失败就保持 null，调用方显示首字兜底 —— 头像加载不出来不该挡住页面。
 */
object RemoteImages {

    private const val MAX_BYTES = 3 * 1024 * 1024
    private const val CACHE_BYTES = 32 * 1024 * 1024

    private val cache = object : LruCache<String, Bitmap>(CACHE_BYTES) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
    }

    private val client = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val states = mutableMapOf<String, MutableStateFlow<Bitmap?>>()
    private val inflight = mutableSetOf<String>()

    /** 同一个 URL 共用一份状态：多处同时引用只发一次请求。 */
    fun stateOf(url: String): StateFlow<Bitmap?> {
        val flow = synchronized(states) {
            states.getOrPut(url) { MutableStateFlow(cache.get(url)) }
        }
        if (flow.value == null) {
            load(url)
        }
        return flow
    }

    private fun load(url: String) {
        synchronized(inflight) {
            if (!inflight.add(url)) {
                return
            }
        }
        scope.launch {
            val bitmap = runCatching {
                val response = client.newCall(Request.Builder().url(url).build()).execute()
                response.use {
                    if (!it.isSuccessful) {
                        return@use null
                    }
                    val body = it.body ?: return@use null
                    if (body.contentLength() > MAX_BYTES) {
                        return@use null
                    }
                    val bytes = body.bytes()
                    if (bytes.size > MAX_BYTES) {
                        return@use null
                    }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                }
            }.getOrNull()
            synchronized(inflight) { inflight.remove(url) }
            if (bitmap != null) {
                cache.put(url, bitmap)
                synchronized(states) { states[url] }?.value = bitmap
            }
        }
    }
}
