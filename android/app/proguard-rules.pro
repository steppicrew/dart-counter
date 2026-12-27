# The app's own classes are few; the Capacitor bridge reaches plugin methods by name.
-keep class de.steppicrew.doublecheck.** { *; }

# Readable stack traces in Play, with the uploaded mapping.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Left out in build.gradle. Billing's logger switches itself off when it is missing.
-dontwarn com.google.android.datatransport.**
