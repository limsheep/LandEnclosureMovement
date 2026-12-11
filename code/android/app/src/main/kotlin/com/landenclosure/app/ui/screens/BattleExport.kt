package com.landenclosure.app.ui.screens

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import kotlin.math.roundToInt

/**
 * 战报导出归一：PRD BATTLE-H5PRO 要求卡面按 3:4 出图 1080×1440。
 *
 * H5 只把卡面的 CSS rect 交给原生（export-flow.js 的 3:4 = 360×480 CSS，导出 1080×1440），
 * 真机上 rect 乘 density 后是 1100×1470 左右的物理像素 —— 所以这里先按 3:4 居中裁切，
 * 再整体缩放到固定 1080×1440，保证任何机型、任何 density 导出尺寸都不漂移。
 *
 * 裁切与缩放作用在「已经合成好的卡面位图」（底图 + 领地轮廓 + 文案）上，
 * 圈内底图和轮廓共用同一个变换矩阵，缩放不会让两者错位。
 */
object BattleExport {
    const val WIDTH = 1080
    const val HEIGHT = 1440
    const val ASPECT = WIDTH.toFloat() / HEIGHT.toFloat()

    /**
     * 居中裁成 3:4 后缩放到 [width]×[height]。
     * 入参是卡面截图，返回新位图；调用方负责回收 [source]。
     */
    fun normalize(source: Bitmap, width: Int = WIDTH, height: Int = HEIGHT): Bitmap {
        val output = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val targetRatio = width.toDouble() / height.toDouble()
        val sourceRatio = source.width.toDouble() / source.height.toDouble()
        val cropWidth: Int
        val cropHeight: Int
        if (sourceRatio > targetRatio) {
            // 源图更宽：左右各裁一点
            cropHeight = source.height
            cropWidth = (source.height * targetRatio).roundToInt()
        } else {
            // 源图更高：上下各裁一点
            cropWidth = source.width
            cropHeight = (source.width / targetRatio).roundToInt()
        }
        val safeWidth = cropWidth.coerceIn(1, source.width)
        val safeHeight = cropHeight.coerceIn(1, source.height)
        val left = (source.width - safeWidth) / 2
        val top = (source.height - safeHeight) / 2
        canvas.drawBitmap(
            source,
            Rect(left, top, left + safeWidth, top + safeHeight),
            Rect(0, 0, width, height),
            Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG).apply { isFilterBitmap = true }
        )
        canvas.setBitmap(null)
        return output
    }
}
