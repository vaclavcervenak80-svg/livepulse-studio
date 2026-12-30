package sk.vasek.hesla.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** Stitch štýl: tmavomodré pozadie, biela a žltá ako akcenty, veľké prehľadné prvky. */
object StitchColors {
    val Navy = Color(0xFF081A3A)
    val NavySurface = Color(0xFF102A55)
    val NavyElevated = Color(0xFF173668)
    val NavyBorder = Color(0xFF2B4E86)
    val White = Color(0xFFFFFFFF)
    val OffWhite = Color(0xFFDCE6F7)
    val Muted = Color(0xFFB8CAE6)
    val Yellow = Color(0xFFFFD23F)
    val YellowDark = Color(0xFFE5B91B)
    val OnYellow = Color(0xFF081A3A)
    val Error = Color(0xFFFF8A80)
    val Success = Color(0xFF8CE6B0)
}

private val ColorScheme = darkColorScheme(
    primary = StitchColors.Yellow,
    onPrimary = StitchColors.OnYellow,
    secondary = StitchColors.White,
    onSecondary = StitchColors.Navy,
    background = StitchColors.Navy,
    onBackground = StitchColors.White,
    surface = StitchColors.NavySurface,
    onSurface = StitchColors.White,
    surfaceVariant = StitchColors.NavyElevated,
    onSurfaceVariant = StitchColors.OffWhite,
    outline = StitchColors.NavyBorder,
    error = StitchColors.Error,
    onError = StitchColors.Navy
)

private val AppTypography = Typography(
    displayLarge = TextStyle(fontSize = 34.sp, lineHeight = 42.sp, fontWeight = FontWeight.Bold, color = StitchColors.White),
    headlineMedium = TextStyle(fontSize = 26.sp, lineHeight = 34.sp, fontWeight = FontWeight.Bold, color = StitchColors.White),
    titleLarge = TextStyle(fontSize = 22.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, color = StitchColors.White),
    titleMedium = TextStyle(fontSize = 18.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold, color = StitchColors.White),
    bodyLarge = TextStyle(fontSize = 17.sp, lineHeight = 25.sp, color = StitchColors.OffWhite),
    bodyMedium = TextStyle(fontSize = 15.sp, lineHeight = 22.sp, color = StitchColors.Muted),
    labelLarge = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold)
)

@Composable
fun MojeHeslaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ColorScheme,
        typography = AppTypography,
        content = content
    )
}
