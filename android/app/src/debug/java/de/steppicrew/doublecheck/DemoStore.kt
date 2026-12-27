package de.steppicrew.doublecheck

import android.content.Context
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import java.math.BigDecimal

/**
 * Play doesn't know the debug package, so the debug build sells demo plans that cost nothing.
 * `adb shell pm clear` ends the demo subscription. The release build has an empty twin.
 */
object DemoStore {
    private fun prefs(context: Context) = context.getSharedPreferences("demo-subscription", Context.MODE_PRIVATE)

    fun plans(): JSArray? = JSArray().apply {
        put(plan("yearly", BuildConfig.DEMO_PRICE_YEAR, "P1Y"))
        put(plan("monthly", BuildConfig.DEMO_PRICE_MONTH, "P1M"))
    }

    private fun plan(id: String, price: String, period: String) = JSObject()
        .put("id", id)
        .put("price", "${price.replace('.', ',')} € (Demo)")
        .put("priceMicros", BigDecimal(price).movePointRight(6).toLong())
        .put("period", period)
        .put("trial", "P${BuildConfig.DEMO_TRIAL_DAYS}D")

    fun active(context: Context): Boolean = prefs(context).getBoolean("active", false)

    fun buy(context: Context): Boolean {
        prefs(context).edit().putBoolean("active", true).apply()
        return true
    }
}
