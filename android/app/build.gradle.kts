import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
    // Capturas de las pantallas clave en pruebas JVM (no afecta al APK)
    alias(libs.plugins.paparazzi)
}

/**
 * Las credenciales de Supabase no se escriben en el código: se leen del
 * `.env.local` que ya usa la web, para que haya una sola fuente y no queden
 * llaves dentro del APK ni en el repositorio.
 */
val env = Properties().apply {
    val archivo = rootProject.file("../.env.local")
    if (archivo.exists()) archivo.inputStream().use { load(it) }
}
fun env(clave: String, porDefecto: String = ""): String =
    (env.getProperty(clave) ?: System.getenv(clave) ?: porDefecto).trim()

/**
 * La firma de la versión que se entrega. La clave vive fuera del repositorio
 * y `keystore.properties` solo dice dónde está: sin ese archivo se compila
 * igual, pero la versión de entrega sale sin firmar y no se puede instalar.
 */
val firma = Properties().apply {
    val archivo = rootProject.file("keystore.properties")
    if (archivo.exists()) archivo.inputStream().use { load(it) }
}

android {
    namespace = "pe.servicon.sigov"
    compileSdk = 34

    defaultConfig {
        applicationId = "pe.servicon.sigov"
        minSdk = 26          // Android 8: cubre los equipos de obra en uso
        targetSdk = 34
        versionCode = 30
        versionName = "1.25.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // El APK que se entrega lleva solo lo de los celulares (ARM). El
        // motor del mapa para x86 —emuladores y casi ningún teléfono— son
        // 23 MB que nadie en obra usa. Se pide con -PsoloCelulares.
        if (project.hasProperty("soloCelulares")) {
            ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
        }

        buildConfigField("String", "SUPABASE_URL", "\"${env("NEXT_PUBLIC_SUPABASE_URL")}\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"${env("NEXT_PUBLIC_SUPABASE_ANON_KEY")}\"")
        buildConfigField("String", "WEB_URL", "\"${env("NEXT_PUBLIC_SITE_URL", "https://sigov.vercel.app")}\"")
    }

    signingConfigs {
        if (firma.getProperty("storeFile") != null) {
            create("entrega") {
                storeFile = file(firma.getProperty("storeFile"))
                storePassword = firma.getProperty("storePassword")
                keyAlias = firma.getProperty("keyAlias")
                keyPassword = firma.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            // En el emulador, los módulos web se prueban contra el servidor local
            // Para una demo en un celular real: SIGOV_WEB_URL_DEBUG en .env.local o en el entorno
            buildConfigField("String", "WEB_URL", "\"${env("SIGOV_WEB_URL_DEBUG", "http://10.0.2.2:3100")}\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("entrega")?.let { signingConfig = it }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        isCoreLibraryDesugaringEnabled = true
    }

    kotlinOptions { jvmTarget = "17" }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "META-INF/INDEX.LIST")
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.material.icons.extended)
    implementation(libs.androidx.navigation.compose)

    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)

    // Supabase: la misma base que usa la web administrativa
    implementation(platform(libs.supabase.bom))
    implementation(libs.supabase.postgrest)
    implementation(libs.supabase.auth)
    implementation(libs.supabase.storage)
    implementation(libs.supabase.realtime)
    implementation(libs.ktor.client.okhttp)
    implementation(libs.ktor.client.content.negotiation)
    implementation(libs.ktor.serialization.json)

    // Sin señal: base local, preferencias y cola de envío
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)
    implementation(libs.datastore.preferences)
    implementation(libs.work.runtime.ktx)

    // El mapa: la misma cartografía abierta que usa el panel web, sin clave
    // de API ni costo de licencia.
    implementation(libs.maplibre)

    // Cámara, ubicación e imágenes
    implementation(libs.camera.core)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.play.services.location)
    implementation(libs.coil.compose)
    implementation(libs.exifinterface)
    implementation(libs.accompanist.permissions)

    implementation(libs.hilt.android)
    ksp(libs.hilt.compiler)
    implementation(libs.hilt.navigation.compose)
    implementation(libs.hilt.work)
    ksp(libs.hilt.work.compiler)

    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.2")

    debugImplementation(libs.androidx.ui.tooling)
    debugImplementation(libs.androidx.ui.test.manifest)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.ui.test.junit4)
}
