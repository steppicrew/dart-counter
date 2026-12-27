package de.steppicrew.doublecheck

import android.content.Context
import com.getcapacitor.JSArray

/** The debug build sells demo plans from here; a release only what Play has. */
@Suppress("UNUSED_PARAMETER")
object DemoStore {
    fun plans(): JSArray? = null

    fun active(context: Context): Boolean = false

    fun buy(context: Context): Boolean = false
}
