package sk.livepulse.studio

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.view.Gravity
import android.graphics.drawable.ClipDrawable
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.graphics.drawable.RippleDrawable

/**
 * Stitch-inspired dark color palette built around purple and azure accents.
 */
internal object StitchColors {
    const val BG_PRIMARY: Int = 0xFF0B1020.toInt()
    const val BG_TOP: Int = 0xFF14102B.toInt()
    const val BG_BOTTOM: Int = 0xFF0A1524.toInt()

    const val SURFACE_TOP: Int = 0xFF161F38.toInt()
    const val SURFACE_BOTTOM: Int = 0xFF121A2E.toInt()
    const val SURFACE_BORDER: Int = 0xFF283659.toInt()
    const val SURFACE_SUBTLE: Int = 0xFF131C30.toInt()
    const val BORDER_SUBTLE: Int = 0xFF2A375C.toInt()

    const val BOTTOM_BAR: Int = 0xFF0D1426.toInt()
    const val DIVIDER: Int = 0xFF22304F.toInt()

    const val PURPLE: Int = 0xFF8B5CF6.toInt()
    const val PURPLE_DARK: Int = 0xFF7C3AED.toInt()
    const val PURPLE_SOFT: Int = 0xFFC4B5FD.toInt()
    const val PURPLE_LIGHT: Int = 0xFFDDD6FE.toInt()

    const val AZURE: Int = 0xFF38BDF8.toInt()
    const val AZURE_SOFT: Int = 0xFF7DD3FC.toInt()

    const val TEXT_PRIMARY: Int = 0xFFF8FAFC.toInt()
    const val TEXT_BODY: Int = 0xFFD3DCEF.toInt()
    const val TEXT_SUBTITLE: Int = 0xFFB4C0DE.toInt()
    const val TEXT_MUTED: Int = 0xFF94A3B8.toInt()
    const val WHITE: Int = 0xFFFFFFFF.toInt()

    const val TRACK_BG: Int = 0xFF26314F.toInt()

    const val SECONDARY_BG: Int = 0xFF1B2542.toInt()
    const val SECONDARY_BORDER: Int = 0xFF314066.toInt()
    const val ACCENT_BG: Int = 0xFF281C4A.toInt()
    const val ACCENT_BORDER: Int = 0xFF7C3AED.toInt()
    const val DANGER_BG: Int = 0xFF2B192F.toInt()
    const val DANGER_BORDER: Int = 0xFF6D2E50.toInt()
    const val DANGER_TEXT: Int = 0xFFFDA4AF.toInt()

    const val CHIP_BG: Int = 0xFF162038.toInt()
    const val CHIP_BORDER: Int = 0xFF2D3B60.toInt()
    const val NAV_ACTIVE_BG: Int = 0xFF2A1E4E.toInt()

    // Gradient stops chosen so white labels keep WCAG AA contrast on every stop.
    val PRIMARY_GRADIENT: IntArray = intArrayOf(
        0xFF7C3AED.toInt(),
        0xFF4F46E5.toInt(),
        0xFF0369A1.toInt()
    )

    const val RIPPLE_PURPLE: Int = 0x338B5CF6
    const val RIPPLE_ON_PRIMARY: Int = 0x4DFFFFFF
    const val RIPPLE_ACCENT: Int = 0x4D8B5CF6
    const val RIPPLE_DANGER: Int = 0x33FB7185
}

internal enum class ButtonVisualStyle {
    PRIMARY,
    SECONDARY,
    ACCENT,
    DANGER
}

/**
 * Builds rounded, gradient and ripple drawables for the Stitch-style screens.
 */
internal class StitchUi(context: Context) {
    private val density: Float = context.resources.displayMetrics.density

    val mediumTypeface: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)

    fun tint(color: Int): ColorStateList = ColorStateList.valueOf(color)

    fun checkBoxTint(): ColorStateList = ColorStateList(
        arrayOf(
            intArrayOf(android.R.attr.state_checked),
            intArrayOf()
        ),
        intArrayOf(StitchColors.AZURE, StitchColors.TEXT_MUTED)
    )

    fun rootBackground(): Drawable = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(StitchColors.BG_TOP, StitchColors.BG_PRIMARY, StitchColors.BG_BOTTOM)
    )

    fun logoBadgeBackground(): Drawable = rounded(
        0xFF1D1640.toInt(),
        radiusDp = 18,
        strokeColor = StitchColors.PURPLE_DARK,
        strokeDp = 1
    )

    fun cardBackground(): Drawable = GradientDrawable(
        GradientDrawable.Orientation.TOP_BOTTOM,
        intArrayOf(StitchColors.SURFACE_TOP, StitchColors.SURFACE_BOTTOM)
    ).apply {
        cornerRadius = px(20)
        setStroke(strokePx(1), StitchColors.SURFACE_BORDER)
    }

    fun emptyBackground(): Drawable = rounded(
        StitchColors.SURFACE_SUBTLE,
        radiusDp = 16,
        strokeColor = StitchColors.BORDER_SUBTLE,
        strokeDp = 1
    )

    fun buttonBackground(style: ButtonVisualStyle): Drawable = when (style) {
        ButtonVisualStyle.PRIMARY -> RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_ON_PRIMARY),
            gradient(StitchColors.PRIMARY_GRADIENT, radiusDp = 16),
            mask(radiusDp = 16)
        )
        ButtonVisualStyle.SECONDARY -> RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_PURPLE),
            rounded(
                StitchColors.SECONDARY_BG,
                radiusDp = 14,
                strokeColor = StitchColors.SECONDARY_BORDER,
                strokeDp = 1
            ),
            mask(radiusDp = 14)
        )
        ButtonVisualStyle.ACCENT -> RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_ACCENT),
            rounded(
                StitchColors.ACCENT_BG,
                radiusDp = 14,
                strokeColor = StitchColors.ACCENT_BORDER,
                strokeDp = 1
            ),
            mask(radiusDp = 14)
        )
        ButtonVisualStyle.DANGER -> RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_DANGER),
            rounded(
                StitchColors.DANGER_BG,
                radiusDp = 14,
                strokeColor = StitchColors.DANGER_BORDER,
                strokeDp = 1
            ),
            mask(radiusDp = 14)
        )
    }

    fun chipBackground(selected: Boolean): Drawable = if (selected) {
        RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_ON_PRIMARY),
            gradient(StitchColors.PRIMARY_GRADIENT, radiusDp = 24),
            mask(radiusDp = 24)
        )
    } else {
        RippleDrawable(
            ColorStateList.valueOf(StitchColors.RIPPLE_PURPLE),
            rounded(
                StitchColors.CHIP_BG,
                radiusDp = 24,
                strokeColor = StitchColors.CHIP_BORDER,
                strokeDp = 1
            ),
            mask(radiusDp = 24)
        )
    }

    fun navBackground(selected: Boolean): Drawable = RippleDrawable(
        ColorStateList.valueOf(StitchColors.RIPPLE_PURPLE),
        if (selected) {
            rounded(
                StitchColors.NAV_ACTIVE_BG,
                radiusDp = 14,
                strokeColor = StitchColors.ACCENT_BORDER,
                strokeDp = 1
            )
        } else {
            rounded(Color.TRANSPARENT, radiusDp = 14)
        },
        mask(radiusDp = 14)
    )

    fun statusBannerBackground(state: LiveConnectionState): Drawable {
        val (fill, border) = statusBannerColors(state)
        return rounded(fill, radiusDp = 16, strokeColor = border, strokeDp = 1)
    }

    fun statusDot(state: LiveConnectionState): Drawable {
        val (_, _, dotColor) = statusBannerColors(state)
        return GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(dotColor)
        }
    }

    fun progressDrawable(): Drawable {
        val track = rounded(StitchColors.TRACK_BG, radiusDp = 6)
        val fill = gradient(
            intArrayOf(StitchColors.PURPLE, StitchColors.AZURE),
            radiusDp = 6
        )
        val clip = ClipDrawable(fill, Gravity.START, ClipDrawable.HORIZONTAL)
        return LayerDrawable(arrayOf(track, clip)).apply {
            setId(0, android.R.id.background)
            setId(1, android.R.id.progress)
        }
    }

    private fun statusBannerColors(state: LiveConnectionState): Triple<Int, Int, Int> =
        when (state) {
            LiveConnectionState.CONNECTED -> Triple(
                0xFF0E283D.toInt(),
                StitchColors.AZURE,
                StitchColors.AZURE
            )
            LiveConnectionState.CONNECTING,
            LiveConnectionState.RECONNECTING -> Triple(
                0xFF21163B.toInt(),
                StitchColors.PURPLE,
                StitchColors.PURPLE_SOFT
            )
            LiveConnectionState.ERROR -> Triple(
                0xFF271538.toInt(),
                StitchColors.PURPLE_DARK,
                StitchColors.PURPLE_SOFT
            )
            LiveConnectionState.OFFLINE -> Triple(
                StitchColors.SURFACE_SUBTLE,
                StitchColors.SURFACE_BORDER,
                StitchColors.TEXT_MUTED
            )
        }

    private fun rounded(
        fillColor: Int,
        radiusDp: Int,
        strokeColor: Int? = null,
        strokeDp: Int = 0
    ): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = px(radiusDp)
        setColor(fillColor)
        if (strokeColor != null && strokeDp > 0) {
            setStroke(strokePx(strokeDp), strokeColor)
        }
    }

    private fun gradient(
        colors: IntArray,
        radiusDp: Int,
        orientation: GradientDrawable.Orientation = GradientDrawable.Orientation.LEFT_RIGHT
    ): GradientDrawable = GradientDrawable(orientation, colors).apply {
        cornerRadius = px(radiusDp)
    }

    private fun mask(radiusDp: Int): GradientDrawable = rounded(Color.WHITE, radiusDp = radiusDp)

    private fun px(dp: Int): Float = dp * density

    private fun strokePx(dp: Int): Int = (dp * density).toInt().coerceAtLeast(1)
}
