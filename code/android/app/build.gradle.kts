import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// 发布签名：keystore.properties 不入库，缺失时 release 退化为未签名（仅用于本地验证）。
val keystorePropertiesFile = rootProject.file("keystore.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.exists()) {
        keystorePropertiesFile.inputStream().use { load(it) }
    }
}

// 华为 AGC 配置：优先读 app/agconnect-services.json（AGC 控制台下载），
// 没有文件时退回 -PhuaweiAppId / -PhuaweiApiKey 构建参数。
val agconnectFile = file("agconnect-services.json")
val agcClient: Map<*, *> = if (agconnectFile.exists()) {
    @Suppress("UNCHECKED_CAST")
    (groovy.json.JsonSlurper().parse(agconnectFile) as Map<*, *>)["client"] as? Map<*, *> ?: emptyMap<Any, Any>()
} else {
    emptyMap<Any, Any>()
}
fun agcValue(key: String, fallback: String): String =
    (agcClient[key] as? String)?.takeIf { it.isNotBlank() } ?: fallback

// 版本号单一来源：仓库根 version.json，与鸿蒙端、服务端保持一致。
val versionManifest = rootProject.file("../../version.json")
val versionText = if (versionManifest.exists()) versionManifest.readText() else ""
fun versionField(key: String, fallback: String): String =
    Regex("\"" + key + "\"\\s*:\\s*\"([^\"]+)\"").find(versionText)?.groupValues?.get(1) ?: fallback
val appVersionName = versionField("versionName", "2.4.0")
val appVersionCode = Regex("\"versionCode\"\\s*:\\s*(\\d+)").find(versionText)?.groupValues?.get(1)?.toInt() ?: 2004000

android {
    namespace = "com.landenclosure.app"
    compileSdk = 35

    defaultConfig {
        // AGC 里 com.landenclosure.app 已被鸿蒙应用占用，Android 包名单独使用 .android 后缀。
        applicationId = "com.landenclosure.android"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName

        // 本地联调可用 -PapiBase=http://10.0.2.2:8080/v1 覆盖默认线上地址。
        val apiBase = (project.findProperty("apiBase") as String?) ?: "https://120-25-102-120.sslip.io/v1"
        buildConfigField("String", "API_BASE", "\"$apiBase\"")
        buildConfigField("String", "TILE_URL", "\"https://tile.openstreetmap.org/{z}/{x}/{y}.png\"")
        buildConfigField("int", "VERSION_CODE", appVersionCode.toString())
        buildConfigField("String", "VERSION_NAME", "\"$appVersionName\"")

        // 华为账号（Account Kit）参数：默认沿用 HarmonyOS 端同一个 AGC Client ID。
        // 在 AGC 中给 Android 应用单独创建应用后，用 -PhuaweiAppId / -PhuaweiApiKey 覆盖，
        // 或直接把 agconnect-services.json 放到 app/ 目录。
        val huaweiClientId = (project.findProperty("huaweiClientId") as String?)
            ?: agcValue("client_id", "6917623325908891395")
        val huaweiAppId = (project.findProperty("huaweiAppId") as String?)
            ?: agcValue("app_id", "")
        val huaweiApiKey = (project.findProperty("huaweiApiKey") as String?)
            ?: agcValue("api_key", "")
        buildConfigField("String", "HUAWEI_CLIENT_ID", "\"$huaweiClientId\"")
        buildConfigField("String", "HUAWEI_APP_ID", "\"$huaweiAppId\"")
        buildConfigField("String", "HUAWEI_API_KEY", "\"$huaweiApiKey\"")

        // 网页 OAuth（authorize 端点）用的 client_id 与 App ID 不同：
        // agconnect-services.json 里的 client_id 只服务于 HMS 原生登录，
        // 华为账号 authorize 端点只认 AGC 应用的应用 ID（形如 120144523），
        // 传 json 的 client_id 会返回 {"error":1101,"sub_error":20003}。
        val huaweiOauthClientId = (project.findProperty("huaweiOauthClientId") as String?)
            ?: agcValue("app_id", "120144523")
        buildConfigField("String", "HUAWEI_OAUTH_CLIENT_ID", "\"$huaweiOauthClientId\"")
    }

    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (keystorePropertiesFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    // 3.0 会员 H5 与鸿蒙共用一套源码，构建时直接作为 Android assets。
    sourceSets.getByName("main").assets.srcDir(file("../../h5/member"))
}

// 2.5 战报 H5 与鸿蒙共用同一套 H5Pro 战报；放到 assets/battle-report，避免和会员 H5 的根文件冲突。
val syncBattleAssets by tasks.registering(Copy::class) {
    from(file("../../h5/battle-report"))
    into(layout.projectDirectory.dir("src/main/assets/battle-report"))
}
tasks.named("preBuild").configure { dependsOn(syncBattleAssets) }

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.12.01")
    implementation(composeBom)
    androidTestImplementation(composeBom)

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.5")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.datastore:datastore-preferences:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // 华为账号登录（Account Kit / HMS Core）
    implementation("com.huawei.hms:hwid:6.12.0.300")
    implementation("com.huawei.agconnect:agconnect-core:1.9.1.301")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
