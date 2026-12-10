plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "vn.trantiendat.ttdoffline"
    compileSdk = 35
    defaultConfig {
        applicationId = "vn.trantiendat.ttdoffline"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }
}
