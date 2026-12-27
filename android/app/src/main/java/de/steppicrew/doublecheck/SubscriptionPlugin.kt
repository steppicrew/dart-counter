package de.steppicrew.doublecheck

import android.content.Intent
import android.net.Uri
import android.util.Log
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The subscription for camera scoring (src/subscription/subscriptionStore.ts): one Play product
 * with a base plan per period, each with an offer for the free trial. scripts/play-subscription.ts
 * creates them. Play runs the trial, so installing the app again doesn't start a new one.
 *
 * There is no server: the app believes the Play Store app on the phone.
 */
@CapacitorPlugin(name = "Subscription")
class SubscriptionPlugin : Plugin() {
    private lateinit var client: BillingClient

    @Volatile
    private var details: ProductDetails? = null
    private var pendingBuy: PluginCall? = null

    override fun load() {
        client = BillingClient.newBuilder(context.applicationContext)
            .setListener(::onPurchasesUpdated)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build()
    }

    /** {answered, active, pending, plans}, see SubscriptionPlugin in subscriptionStore.ts. */
    @PluginMethod
    fun status(call: PluginCall) {
        withClient(
            ready = { queryDetails { queryPurchases(call) } },
            unavailable = { resolveStatus(call, null) },
        )
    }

    @PluginMethod
    fun buy(call: PluginCall) {
        val product = details
        if (product == null) {
            if (DemoStore.buy(context)) finish(call, "purchased") else call.reject("Plans not loaded")
            return
        }
        val offer = offers(product)[call.getString("plan")]
        if (offer == null) {
            call.reject("Unknown plan")
            return
        }
        synchronized(this) {
            if (pendingBuy != null) {
                call.reject("A purchase is already in progress")
                return
            }
            pendingBuy = call
        }
        val item = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(product).setOfferToken(offer.offerToken).build()
        val params = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(item)).build()
        activity.runOnUiThread {
            val result = client.launchBillingFlow(activity, params)
            if (result.responseCode != BillingResponseCode.OK) finishBuy(statusFor(result))
        }
    }

    @PluginMethod
    fun manage(call: PluginCall) {
        val page = Uri.parse("https://play.google.com/store/account/subscriptions").buildUpon()
            .appendQueryParameter("sku", PRODUCT)
            .appendQueryParameter("package", context.packageName)
            .build()
        activity.startActivity(Intent(Intent.ACTION_VIEW, page))
        call.resolve()
    }

    private fun withClient(ready: () -> Unit, unavailable: () -> Unit) {
        if (client.isReady) {
            ready()
            return
        }
        client.startConnection(object : BillingClientStateListener {
            // Billing may connect again later and call this once more; the call is answered by then.
            private var answered = false

            override fun onBillingSetupFinished(result: BillingResult) {
                if (answered) return
                answered = true
                if (result.responseCode == BillingResponseCode.OK) {
                    ready()
                } else {
                    Log.i(TAG, "Billing unavailable: ${result.responseCode}")
                    unavailable()
                }
            }

            override fun onBillingServiceDisconnected() = Unit
        })
    }

    private fun queryDetails(then: () -> Unit) {
        val product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT).setProductType(BillingClient.ProductType.SUBS).build()
        val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(product)).build()
        client.queryProductDetailsAsync(params) { result, response ->
            if (result.responseCode == BillingResponseCode.OK) {
                details = response.productDetailsList.firstOrNull { it.productId == PRODUCT }
            }
            then()
        }
    }

    private fun queryPurchases(call: PluginCall) {
        val params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()
        client.queryPurchasesAsync(params) { result, purchases ->
            val ours = purchases.filter { PRODUCT in it.products }
            ours.forEach(::acknowledge)
            resolveStatus(call, ours.takeIf { result.responseCode == BillingResponseCode.OK })
        }
    }

    /** `purchases` is null when Play didn't say. */
    private fun resolveStatus(call: PluginCall, purchases: List<Purchase>?) {
        val demo = if (details == null) DemoStore.plans() else null
        val active = purchases.orEmpty().any { it.purchaseState == Purchase.PurchaseState.PURCHASED }
        call.resolve(
            JSObject()
                .put("answered", purchases != null || demo != null)
                .put("active", active || (demo != null && DemoStore.active(context)))
                .put("pending", purchases.orEmpty().any { it.purchaseState == Purchase.PurchaseState.PENDING })
                .put("plans", demo ?: plans()),
        )
    }

    private fun plans(): JSArray {
        val plans = JSArray()
        val offers = details?.let(::offers).orEmpty()
        for ((id, offer) in offers.entries.sortedByDescending { price(it.value)?.priceAmountMicros ?: 0 }) {
            val price = price(offer) ?: continue
            plans.put(
                JSObject()
                    .put("id", id)
                    .put("price", price.formattedPrice)
                    .put("priceMicros", price.priceAmountMicros)
                    .put("period", price.billingPeriod)
                    .put("trial", trial(offer)?.billingPeriod ?: JSObject.NULL),
            )
        }
        return plans
    }

    /** Per base plan the offer with the free trial, else the plain plan. Play lists only what this user can have. */
    private fun offers(product: ProductDetails): Map<String, ProductDetails.SubscriptionOfferDetails> =
        product.subscriptionOfferDetails.orEmpty()
            .groupBy { it.basePlanId }
            .mapValues { (_, all) -> all.firstOrNull { trial(it) != null } ?: all.firstOrNull { it.offerId == null } ?: all.first() }

    private fun trial(offer: ProductDetails.SubscriptionOfferDetails) =
        offer.pricingPhases.pricingPhaseList.firstOrNull { it.priceAmountMicros == 0L }

    /** What is paid in the end: the last phase is the one that repeats. */
    private fun price(offer: ProductDetails.SubscriptionOfferDetails) = offer.pricingPhases.pricingPhaseList.lastOrNull()

    private fun onPurchasesUpdated(result: BillingResult, purchases: List<Purchase>?) {
        val ours = purchases.orEmpty().filter { PRODUCT in it.products }
        ours.forEach(::acknowledge)
        finishBuy(
            when {
                result.responseCode != BillingResponseCode.OK -> statusFor(result)
                ours.any { it.purchaseState == Purchase.PurchaseState.PURCHASED } -> "purchased"
                ours.any { it.purchaseState == Purchase.PurchaseState.PENDING } -> "pending"
                else -> "error"
            },
        )
    }

    /** Without it Play refunds after three days. Tried again with every status(). */
    private fun acknowledge(purchase: Purchase) {
        if (purchase.isAcknowledged || purchase.purchaseState != Purchase.PurchaseState.PURCHASED) return
        val params = AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.purchaseToken).build()
        client.acknowledgePurchase(params) {
            if (it.responseCode != BillingResponseCode.OK) Log.w(TAG, "Acknowledge failed: ${it.responseCode}")
        }
    }

    private fun statusFor(result: BillingResult) = when (result.responseCode) {
        BillingResponseCode.USER_CANCELED -> "cancelled"
        BillingResponseCode.ITEM_ALREADY_OWNED -> "purchased"
        else -> "error"
    }

    private fun finishBuy(status: String) {
        val call = synchronized(this) { pendingBuy.also { pendingBuy = null } }
        if (call != null) finish(call, status)
    }

    private fun finish(call: PluginCall, status: String) = call.resolve(JSObject().put("status", status))

    private companion object {
        const val TAG = "Subscription"

        /** Permanent in Play. Same in scripts/play-subscription.ts. */
        const val PRODUCT = "camera"
    }
}
