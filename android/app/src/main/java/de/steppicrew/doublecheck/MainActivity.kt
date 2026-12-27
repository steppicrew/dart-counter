package de.steppicrew.doublecheck

import android.content.Intent
import android.os.Bundle
import android.view.View
import androidx.activity.OnBackPressedCallback
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity
import kotlin.math.max

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // `cap sync` doesn't find the app's own plugins; they must be there before the bridge starts.
        registerPlugin(ScreenPlugin::class.java)
        registerPlugin(SubscriptionPlugin::class.java)
        super.onCreate(savedInstanceState)
        keepClearOfSystemBars(findViewById(android.R.id.content))
        followHistory()
        DevRoute.open(this, intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        DevRoute.open(this, intent)
    }

    /** Back goes back in the page (src/app/back.ts) and leaves the app only from its first screen. */
    private fun followHistory() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val page = bridge?.webView
                if (page != null && page.canGoBack()) {
                    page.goBack()
                    return
                }
                isEnabled = false
                onBackPressedDispatcher.onBackPressed()
                isEnabled = true
            }
        })
    }

    /**
     * From target SDK 35 on, Android draws the app behind the status bar and the navigation buttons,
     * and a page that scrolls ends up under them. So the page gets the space between them only. What
     * is behind the bars is the window's dark background, and capacitor.config.json sets their icons
     * to light (SystemBars.style DARK), whatever theme the phone has.
     *
     * The page is told that nothing covers it: env(safe-area-inset-*) is 0, or it would keep clear twice.
     */
    private fun keepClearOfSystemBars(content: View) {
        val bars = WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        val keyboard = WindowInsetsCompat.Type.ime()
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val covered = insets.getInsets(bars)
            view.setPadding(covered.left, covered.top, covered.right, max(covered.bottom, insets.getInsets(keyboard).bottom))
            // Zeros instead of CONSUMED, after which a WebView stops following changes.
            WindowInsetsCompat.Builder(insets).setInsets(bars, Insets.NONE).setInsets(keyboard, Insets.NONE).build()
        }
        ViewCompat.requestApplyInsets(content)
    }
}
