package de.steppicrew.doublecheck

import android.content.Intent
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // `cap sync` doesn't find the app's own plugins; they must be there before the bridge starts.
        registerPlugin(ScreenPlugin::class.java)
        registerPlugin(SubscriptionPlugin::class.java)
        super.onCreate(savedInstanceState)
        DevRoute.open(this, intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        DevRoute.open(this, intent)
    }
}
