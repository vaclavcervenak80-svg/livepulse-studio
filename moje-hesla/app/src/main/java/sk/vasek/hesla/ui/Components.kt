package sk.vasek.hesla.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import sk.vasek.hesla.R

val MinTouchTarget = 48.dp
val CardRadius = 24.dp
val ButtonRadius = 16.dp

@Composable
fun StitchBackground(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(StitchColors.Navy)
            .padding(horizontal = 20.dp)
    ) {
        content()
    }
}

@Composable
fun StitchCard(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(CardRadius)),
        color = StitchColors.NavySurface,
        shape = RoundedCornerShape(CardRadius),
        border = BorderStroke(1.dp, StitchColors.NavyBorder),
        tonalElevation = 0.dp
    ) {
        Column(modifier = Modifier.padding(20.dp)) {
            content()
        }
    }
}

@Composable
fun StitchPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
    enabled: Boolean = true
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = MinTouchTarget + 8.dp)
            .semantics {
                if (contentDescription != null) this.contentDescription = contentDescription
            },
        shape = RoundedCornerShape(ButtonRadius),
        colors = ButtonDefaults.buttonColors(
            containerColor = StitchColors.Yellow,
            contentColor = StitchColors.OnYellow,
            disabledContainerColor = StitchColors.NavyElevated,
            disabledContentColor = StitchColors.Muted
        )
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold
        )
    }
}

@Composable
fun StitchSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
    icon: Painter? = null
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier
            .fillMaxWidth()
            .heightIn(min = MinTouchTarget + 8.dp)
            .semantics {
                if (contentDescription != null) this.contentDescription = contentDescription
            },
        shape = RoundedCornerShape(ButtonRadius),
        border = BorderStroke(2.dp, StitchColors.Yellow),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = StitchColors.White)
    ) {
        if (icon != null) {
            Icon(
                painter = icon,
                contentDescription = null,
                modifier = Modifier
                    .sizeIn(minWidth = 24.dp, minHeight = 24.dp)
                    .clearAndSetSemantics { }
            )
            Spacer(Modifier.padding(end = 10.dp))
        }
        Text(text = text, style = MaterialTheme.typography.labelLarge, fontSize = 16.sp)
    }
}

@Composable
fun StitchTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    isError: Boolean = false,
    errorMessage: String? = null,
    singleLine: Boolean = true,
    visualTransformation: VisualTransformation = VisualTransformation.None,
    trailingIcon: @Composable (() -> Unit)? = null,
    keyboardOptions: androidx.compose.foundation.text.KeyboardOptions = androidx.compose.foundation.text.KeyboardOptions.Default
) {
    Column(modifier = modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            label = { Text(label) },
            placeholder = placeholder?.let { { Text(it, color = StitchColors.Muted) } },
            isError = isError,
            singleLine = singleLine,
            visualTransformation = visualTransformation,
            trailingIcon = trailingIcon,
            keyboardOptions = keyboardOptions,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = MinTouchTarget + 16.dp)
                .semantics {
                    if (isError && errorMessage != null) contentDescription = "$label. $errorMessage"
                },
            shape = RoundedCornerShape(ButtonRadius),
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = StitchColors.White,
                unfocusedTextColor = StitchColors.White,
                focusedBorderColor = StitchColors.Yellow,
                unfocusedBorderColor = StitchColors.NavyBorder,
                focusedLabelColor = StitchColors.Yellow,
                unfocusedLabelColor = StitchColors.Muted,
                cursorColor = StitchColors.Yellow,
                errorBorderColor = StitchColors.Error,
                errorLabelColor = StitchColors.Error,
                errorTextColor = StitchColors.White
            )
        )
        if (isError && errorMessage != null) {
            Text(
                text = errorMessage,
                color = StitchColors.Error,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 6.dp, start = 4.dp)
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StitchTopBar(
    title: String,
    onBack: (() -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {}
) {
    val backDescription = stringResource(R.string.content_icon_back)
    TopAppBar(
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.accessibleHeading()
            )
        },
        navigationIcon = {
            if (onBack != null) {
                IconButton(
                    onClick = onBack,
                    modifier = Modifier
                        .sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
                        .semantics { contentDescription = backDescription }
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = null,
                        tint = StitchColors.White
                    )
                }
            }
        },
        actions = actions,
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = StitchColors.Navy,
            titleContentColor = StitchColors.White,
            navigationIconContentColor = StitchColors.White,
            actionIconContentColor = StitchColors.White
        )
    )
}

@Composable
fun SectionHeading(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleMedium,
        color = StitchColors.Yellow,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp)
            .accessibleHeading()
    )
}

@Composable
fun StitchIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    description: String,
    onClick: () -> Unit
) {
    IconButton(
        onClick = onClick,
        modifier = Modifier
            .sizeIn(minWidth = MinTouchTarget, minHeight = MinTouchTarget)
            .semantics { contentDescription = description }
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = StitchColors.White)
    }
}
