package sk.vasek.prompty2026.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

val BackgroundGradient = listOf(
    Color(0xFF0B1026),
    Color(0xFF141B42),
    Color(0xFF241B54),
)

val DictateGradient = listOf(
    Color(0xFF6D28D9),
    Color(0xFFA21CAF),
    Color(0xFFBE185D),
)

val DictateStopGradient = listOf(
    Color(0xFF991B1B),
    Color(0xFFBE123C),
)

val CleanGradient = listOf(
    Color(0xFF4338CA),
    Color(0xFF7C3AED),
)

val SurfaceGlass = Color(0xFF1E2447).copy(alpha = 0.92f)
val SurfaceGlassAlt = Color(0xFF2A315C).copy(alpha = 0.92f)
val GradientLight = Color(0xFFE0E7FF)
val GradientMuted = Color(0xFFC7D2FE)
val AccentPink = Color(0xFFF9A8D4)

val AppColorScheme = darkColorScheme(
    primary = Color(0xFFC4B5FD),
    onPrimary = Color(0xFF1E1B4B),
    primaryContainer = Color(0xFF6D28D9),
    onPrimaryContainer = Color.White,
    secondary = AccentPink,
    onSecondary = Color(0xFF4A044E),
    secondaryContainer = Color(0xFF831843),
    onSecondaryContainer = Color.White,
    tertiary = Color(0xFF93C5FD),
    surface = SurfaceGlass,
    onSurface = Color(0xFFF8FAFC),
    surfaceVariant = SurfaceGlassAlt,
    onSurfaceVariant = Color(0xFFE2E8F0),
    outline = Color(0xFFA5B4FC),
    outlineVariant = Color(0xFF6366F1),
    error = Color(0xFFFDA4AF),
    onError = Color(0xFF450A0A),
    errorContainer = Color(0xFF9F1239),
    onErrorContainer = Color.White,
)

/** Veľkosti textov v sp, aby sa rešpektovalo dynamické zväčšenie písma v systéme. */
val AppTypography = Typography(
    headlineSmall = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold, lineHeight = 32.sp),
    titleLarge = TextStyle(fontSize = 22.sp, fontWeight = FontWeight.Bold, lineHeight = 30.sp),
    titleMedium = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold, lineHeight = 26.sp),
    bodyLarge = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.Normal, lineHeight = 24.sp),
    bodyMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Normal, lineHeight = 22.sp),
    labelLarge = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold, lineHeight = 22.sp),
)

val CardShape = RoundedCornerShape(24.dp)
val ButtonShape = RoundedCornerShape(20.dp)

val DictateButtonColors @Composable get() = ButtonDefaults.buttonColors(
    containerColor = Color.Transparent,
    contentColor = Color.White,
)

val GlassCardColors @Composable get() = CardDefaults.cardColors(
    containerColor = SurfaceGlass,
    contentColor = Color(0xFFF8FAFC),
)

fun gradientBrush(colors: List<Color>) = Brush.linearGradient(colors)
