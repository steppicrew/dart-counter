package de.steppicrew.doublecheck

import android.content.Intent
import com.getcapacitor.BridgeActivity

/**
 * Opens a screen directly, because the test phone refuses simulated taps:
 * `adb shell am start -n de.steppicrew.doublecheck.debug/de.steppicrew.doublecheck.MainActivity -e screen play`.
 * The screens are in src/app/devNav.ts. The release build has an empty twin.
 */
object DevRoute {
    fun open(activity: BridgeActivity, intent: Intent?) {
        val screen = intent?.getStringExtra("screen")?.takeIf { it.matches(Regex("[a-z]+")) } ?: return
        activity.bridge.webView.loadUrl("${activity.bridge.localUrl}/?screen=$screen")
    }
}
