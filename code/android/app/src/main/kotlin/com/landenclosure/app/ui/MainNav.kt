package com.landenclosure.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.collectAsState
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.landenclosure.app.LandApp
import com.landenclosure.app.data.formatDistance
import com.landenclosure.app.data.formatDuration
import com.landenclosure.app.ui.components.tokens
import com.landenclosure.app.ui.components.type
import com.landenclosure.app.ui.screens.AboutScreen
import com.landenclosure.app.ui.screens.BattleReportScreen
import com.landenclosure.app.ui.screens.ChronicleScreen
import com.landenclosure.app.ui.screens.DeleteAccountScreen
import com.landenclosure.app.ui.screens.FeedbackDetailScreen
import com.landenclosure.app.ui.screens.FeedbackScreen
import com.landenclosure.app.ui.screens.HomeScreen
import com.landenclosure.app.ui.screens.LeaderboardScreen
import com.landenclosure.app.ui.screens.MemberWebScreen
import com.landenclosure.app.ui.screens.MineScreen
import com.landenclosure.app.ui.screens.NotificationsScreen
import com.landenclosure.app.ui.screens.PassportScreen
import com.landenclosure.app.ui.screens.PrivacyScreen
import com.landenclosure.app.ui.screens.RecordDetailScreen
import com.landenclosure.app.ui.screens.RecordsScreen
import com.landenclosure.app.ui.screens.SeasonScreen
import com.landenclosure.app.ui.screens.SettingsScreen
import com.landenclosure.app.ui.screens.SettlementScreen
import com.landenclosure.app.ui.screens.WorkoutScreen
import com.landenclosure.app.ui.theme.Radius

object Routes {
    const val Home = "home"
    const val Workout = "workout"
    const val Settlement = "settlement"
    const val Records = "records"
    const val RecordDetail = "record/{id}"
    const val Notifications = "notifications"
    const val Leaderboard = "leaderboard"
    const val Settings = "settings"
    const val Passport = "passport"
    const val Season = "season"
    const val Feedback = "feedback"
    const val FeedbackDetail = "feedback/{id}"
    const val Privacy = "privacy"
    const val About = "about"
    const val DeleteAccount = "delete-account"
    const val Member = "member"
    const val Chronicle = "territory/{id}/chronicle"
    const val BattleReport = "territory/{id}/battle"

    fun record(id: String) = "record/$id"
    fun feedbackDetail(id: String) = "feedback/$id"
    fun chronicle(id: String) = "territory/$id/chronicle"
    fun battleReport(id: String) = "territory/$id/battle"
}

@Composable
fun MainNav(app: LandApp) {
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val route = backStack?.destination?.route
    Box(modifier = Modifier.fillMaxSize()) {
    NavHost(
        navController = nav,
        startDestination = Routes.Home,
        modifier = Modifier.fillMaxSize()
    ) {
        composable(Routes.Home) {
            HomeScreen(
                app = app,
                onStartWorkout = { nav.navigate(Routes.Workout) },
                onResumeWorkout = { nav.navigate(Routes.Workout) },
                onOpenRecords = { nav.navigate(Routes.Records) },
                onOpenNotifications = { nav.navigate(Routes.Notifications) },
                onOpenLeaderboard = { nav.navigate(Routes.Leaderboard) },
                onOpenMember = { nav.navigate(Routes.Member) },
                onOpenSettings = { nav.navigate(Routes.Settings) },
                onOpenPassport = { nav.navigate(Routes.Passport) },
                onOpenSeason = { nav.navigate(Routes.Season) },
                onOpenFeedback = { nav.navigate(Routes.Feedback) },
                onOpenRecord = { id -> nav.navigate(Routes.record(id)) },
                onOpenChronicle = { id -> nav.navigate(Routes.chronicle(id)) },
                onOpenBattle = { id -> nav.navigate(Routes.battleReport(id)) }
            )
        }
        composable(Routes.Workout) {
            WorkoutScreen(
                app = app,
                onFinished = {
                    nav.navigate(Routes.Settlement) {
                        popUpTo(Routes.Home)
                        launchSingleTop = true
                    }
                },
                onExit = { nav.popBackStack(Routes.Home, false) },
                onCollapse = { nav.popBackStack(Routes.Home, false) }
            )
        }
        composable(Routes.Settlement) {
            SettlementScreen(
                app = app,
                onDone = {
                    app.appState.clearSettlement()
                    nav.popBackStack(Routes.Home, false)
                }
            )
        }
        composable(Routes.Records) {
            RecordsScreen(app = app, onBack = { nav.popBackStack() }, onOpenRecord = { id -> nav.navigate(Routes.record(id)) })
        }
        composable(
            route = Routes.RecordDetail,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { entry ->
            RecordDetailScreen(
                app = app,
                sessionId = entry.arguments?.getString("id").orEmpty(),
                onBack = { nav.popBackStack() },
                onOpenBattleReport = { id -> nav.navigate(Routes.battleReport(id)) }
            )
        }
        composable(Routes.Notifications) {
            NotificationsScreen(app = app, onBack = { nav.popBackStack() })
        }
        composable(Routes.Leaderboard) {
            LeaderboardScreen(app = app, onBack = { nav.popBackStack() })
        }
        composable(Routes.Settings) {
            SettingsScreen(
                app = app,
                onBack = { nav.popBackStack() },
                onOpenPrivacy = { nav.navigate(Routes.Privacy) },
                onOpenAbout = { nav.navigate(Routes.About) },
                onDeleteAccount = { nav.navigate(Routes.DeleteAccount) },
                onLoggedOut = {
                    nav.navigate(Routes.Home) {
                        popUpTo(0) { inclusive = true }
                    }
                }
            )
        }
        composable(Routes.Passport) {
            PassportScreen(app = app, onBack = { nav.popBackStack() })
        }
        composable(Routes.Member) {
            MemberWebScreen(appSettings = app.settings, onBack = { nav.popBackStack() })
        }
        composable(Routes.Season) {
            SeasonScreen(app = app, onBack = { nav.popBackStack() })
        }
        composable(Routes.Feedback) {
            FeedbackScreen(
                app = app,
                onBack = { nav.popBackStack() },
                onOpenDetail = { id -> nav.navigate(Routes.feedbackDetail(id)) }
            )
        }
        composable(
            route = Routes.FeedbackDetail,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { entry ->
            FeedbackDetailScreen(
                app = app,
                feedbackId = entry.arguments?.getString("id").orEmpty(),
                onBack = { nav.popBackStack() }
            )
        }
        composable(Routes.Privacy) {
            PrivacyScreen(onBack = { nav.popBackStack() })
        }
        composable(Routes.About) {
            AboutScreen(app = app, onBack = { nav.popBackStack() })
        }
        composable(Routes.DeleteAccount) {
            DeleteAccountScreen(
                app = app,
                onBack = { nav.popBackStack() },
                onDeleted = { nav.popBackStack(Routes.Home, false) }
            )
        }
        composable(
            route = Routes.Chronicle,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { entry ->
            ChronicleScreen(
                app = app,
                territoryId = entry.arguments?.getString("id").orEmpty(),
                onBack = { nav.popBackStack() }
            )
        }
        composable(
            route = Routes.BattleReport,
            arguments = listOf(navArgument("id") { type = NavType.StringType })
        ) { entry ->
            BattleReportScreen(
                app = app,
                territoryId = entry.arguments?.getString("id").orEmpty(),
                onBack = { nav.popBackStack() }
            )
        }
    }

        // 运动中收起后，用这颗胶囊回到记录页；记录仍在后台跑。
        val active by app.workout.active.collectAsState()
        if (active != null && route != Routes.Workout) {
            RecordingPill(
                label = "${active!!.sport.label}记录中",
                detail = "${formatDistance(active!!.distanceM)} · ${formatDuration(active!!.elapsedS.toDouble())}",
                paused = active!!.paused,
                bottomPadding = if (route == Routes.Home) 190.dp else 84.dp,
                modifier = Modifier.align(Alignment.BottomCenter)
            ) { nav.navigate(Routes.Workout) { launchSingleTop = true } }
        }
    }
}

@Composable
private fun RecordingPill(
    label: String,
    detail: String,
    paused: Boolean,
    modifier: Modifier = Modifier,
    bottomPadding: Dp = 84.dp,
    onClick: () -> Unit
) {
    val tokens = tokens()
    val type = type()
    Row(
        modifier = modifier
            .navigationBarsPadding()
            .padding(bottom = bottomPadding)
            .padding(horizontal = 20.dp)
            .clip(RoundedCornerShape(Radius.XXL))
            .background(tokens.text.copy(alpha = 0.92f))
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(if (paused) tokens.walk else tokens.run)
        )
        Text(text = label, style = type.caption, color = tokens.canvas, fontWeight = FontWeight.SemiBold)
        Text(text = detail, style = type.caption, color = tokens.canvas.copy(alpha = 0.72f))
        Spacer(Modifier.width(2.dp))
        Text(text = "回到记录", style = type.caption, color = tokens.canvas.copy(alpha = 0.9f))
    }
}
