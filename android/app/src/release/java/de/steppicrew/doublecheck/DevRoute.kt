package de.steppicrew.doublecheck

import android.content.Intent
import com.getcapacitor.BridgeActivity

/** The debug build opens screens from here; a release never does. */
object DevRoute {
    @Suppress("UNUSED_PARAMETER")
    fun open(activity: BridgeActivity, intent: Intent?) = Unit
}
