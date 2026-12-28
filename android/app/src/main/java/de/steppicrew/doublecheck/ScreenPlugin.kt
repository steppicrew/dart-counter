package de.steppicrew.doublecheck

import android.graphics.Color
import android.view.WindowManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Keeps the screen on while a camera or a scoreboard runs, darkens it when nobody looks, and colours what is around the page (src/native/screen.ts). */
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

    /** Only this app's window; the phone's own setting stays as it is. */
    @PluginMethod
    fun dim(call: PluginCall) {
        val on = call.getBoolean("on", false) == true
        activity.runOnUiThread {
            val attributes = activity.window.attributes
            // Not 0: on some phones that switches the screen off, and with it the camera.
            attributes.screenBrightness = if (on) 0.01f else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            activity.window.attributes = attributes
            call.resolve()
        }
    }

    /** Behind the system bars, which the page doesn't reach (MainActivity.keepClearOfSystemBars). */
    @PluginMethod
    fun background(call: PluginCall) {
        val color = try {
            Color.parseColor(call.getString("color"))
        } catch (_: RuntimeException) {
            return call.reject("not a colour")
        }
        activity.runOnUiThread {
            colourBehindBars(activity, color)
            call.resolve()
        }
    }
}
