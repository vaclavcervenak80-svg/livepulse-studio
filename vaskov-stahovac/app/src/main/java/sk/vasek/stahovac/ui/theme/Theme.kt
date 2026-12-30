package sk.vasek.stahovac.ui.theme

import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

/*
 * Farebná paleta Vaškovho sťahovača.
 * Vychádza z pôvodnej XML palety: vysoký kontrast (tmavý text na svetlých
 * kartách), tmavá primárna farba pre tlačidlá s bielym textom a jemný
 * svetlý gradient pozadia obrazoviek.
 */

// Text a povrchy
val Ink = Color(0xFF101C26)
val InkSecondary = Color(0xFF334554)
val CardWhite = Color(0xFFFFFFFF)
val CardOutline = Color(0xFFB8CAD6)

// Primárna
val Primary = Color(0xFF0B4F6C)
val OnPrimary = Color(0xFFFFFFFF)
val PrimaryContainer = Color(0xFFD9EEF7)
val OnPrimaryContainer = Color(0xFF07384D)

// Sekundárna
val Secondary = Color(0xFF5B3678)
val OnSecondary = Color(0xFFFFFFFF)
val SecondaryContainer = Color(0xFFEDE3F7)
val OnSecondaryContainer = Color(0xFF3E1F58)

// Terciárna
val Tertiary = Color(0xFF844908)
val OnTertiary = Color(0xFFFFFFFF)

// Chyba
val ErrorRed = Color(0xFFA3211A)
val OnError = Color(0xFFFFFFFF)
val ErrorContainer = Color(0xFFFCE8E6)
val OnErrorContainer = Color(0xFF7F1711)

// Úspech
val Success = Color(0xFF14532D)

// Gradient pozadia
val GradientStart = Color(0xFFE6F2F8)
val GradientMiddle = Color(0xFFF2F1FA)
val GradientEnd = Color(0xFFF7EFF4)

// Dráha indikátora priebehu
val TrackColor = Color(0xFFD3E2EB)

/** Jemný zvislý gradient používaný ako pozadie každej obrazovky. */
val AppBackgroundBrush: Brush
    get() = Brush.verticalGradient(listOf(GradientStart, GradientMiddle, GradientEnd))

private val VaskovColorScheme = lightColorScheme(
    primary = Primary,
    onPrimary = OnPrimary,
    primaryContainer = PrimaryContainer,
    onPrimaryContainer = OnPrimaryContainer,
    secondary = Secondary,
    onSecondary = OnSecondary,
    secondaryContainer = SecondaryContainer,
    onSecondaryContainer = OnSecondaryContainer,
    tertiary = Tertiary,
    onTertiary = OnTertiary,
    error = ErrorRed,
    onError = OnError,
    errorContainer = ErrorContainer,
    onErrorContainer = OnErrorContainer,
    background = GradientStart,
    onBackground = Ink,
    surface = CardWhite,
    onSurface = Ink,
    surfaceVariant = GradientMiddle,
    onSurfaceVariant = InkSecondary,
    outline = CardOutline,
    outlineVariant = TrackColor,
    inverseSurface = Ink,
    inverseOnSurface = CardWhite,
    scrim = Color.Black
)

/** Svetlá schéma aplikácie (aplikácia je zámerne len svetlá – pozri README). */
@Composable
fun VaskovTheme(content: @Composable () -> Unit) {
    androidx.compose.material3.MaterialTheme(
        colorScheme = VaskovColorScheme,
        typography = VaskovTypography,
        shapes = VaskovShapes,
        content = content
    )
}
