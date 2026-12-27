package de.steppicrew.doublecheck

import android.view.WindowManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Keeps the screen on while a camera or a scoreboard runs (src/native/screen.ts). */
@CapacitorPlugin(name = "Screen")
class ScreenPlugin : Plugin() {
    @PluginMethod
    fun keepOn(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        activity.runOnUiThread {
            val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            if (on) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
            call.resolve()
        }
    }
}
